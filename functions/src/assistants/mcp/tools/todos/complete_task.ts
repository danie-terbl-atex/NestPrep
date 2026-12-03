import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';

import { CLAIM_WINDOW_DAYS } from '../../../../chore_points/chore_eligibility';
import { storedClaim } from '../../../../chore_points/point_documents';
import { claimRef } from '../../../../chore_points/point_refs';
import { isOccurrence } from '../../../../chore_points/occurrence_check';
import { addDays } from '../../../../documents/expiry_schedule';
import { memberRef } from '../../../../household/documents';
import { requireAccess, type AssistantMember } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { requireKnownMembers } from '../../calendar_checks';
import { calendarDate, documentId } from '../../validators';
import { readTask, scheduleOf, todayFor } from './todo_checks';
import {
  completionIdOf,
  completionsOf,
  routinesOf,
  storedTodoCompletion,
  storedTodoRoutine,
  type StoredTodo,
  type StoredTodoRoutine,
} from './todo_documents';
import { taskId } from './todo_inputs';

const input = z.strictObject({
  task_id: taskId,
  date: calendarDate.describe(
    'The day of the occurrence, YYYY-MM-DD: today or up to 7 days back, on a day the to-do happens (list_tasks shows them).',
  ),
  done: z.boolean().default(true).describe('true ticks it off; false unticks it.'),
  for_member_id: documentId
    .optional()
    .describe(
      'Who did it, from get_household: for a child’s chore, the child. Leave out when it was the member you act as.',
    ),
});

const output = z.object({
  task_id: z.string(),
  date: z.string(),
  done: z.boolean(),
  changed: z.boolean().describe('false when it already stood that way, and nothing was written.'),
  completed_for: z.string().nullable(),
  stars: z
    .number()
    .int()
    .describe(
      'Stars this tick gives the child, or this untick takes back (only stars already given); 0 when none. NestPrep moves them a moment later.',
    ),
});

async function routineOf(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  task: StoredTodo,
): Promise<StoredTodoRoutine | undefined> {
  if (task.routineId === null) return undefined;
  const snapshot = await transaction.get(routinesOf(store, householdId).doc(task.routineId));
  const parsed = storedTodoRoutine.safeParse(snapshot.data());
  return snapshot.exists && parsed.success ? parsed.data : undefined;
}

/** The stars `awardChorePoints` moves for [memberId]'s tick: a kid's, on a starred chore. */
async function starsFor(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  task: StoredTodo,
  memberId: string,
): Promise<number> {
  if (task.points === 0) return 0;
  const member = await transaction.get(memberRef(store, householdId, memberId));
  return member.get('role') === 'kid' ? task.points : 0;
}

/** Refuses a day the trigger would ignore: the future, too long ago, or not an occurrence. */
function requireTickable(
  today: string,
  date: string,
  schedule: ReturnType<typeof scheduleOf>,
  ticking: boolean,
): void {
  if (date > today) {
    throw new AssistantRefusal(
      'badRequest',
      'inTheFuture',
      'A to-do can only be ticked off on or after its day. Tick it then.',
    );
  }
  if (date < addDays(today, -CLAIM_WINDOW_DAYS)) {
    throw new AssistantRefusal(
      'badRequest',
      'tooLongAgo',
      `Only the last ${String(CLAIM_WINDOW_DAYS)} days can be ticked off or unticked from an assistant.`,
    );
  }
  // An untick stays allowed after the schedule moved, so the stars the old day earned can go back.
  if (ticking && !isOccurrence(schedule.firstDate, schedule.rule, date)) {
    throw new AssistantRefusal(
      'badRequest',
      'notAnOccurrence',
      'That to-do does not happen on that day. Give a date it happens on (list_tasks shows them).',
    );
  }
}

/**
 * The rules' `mayCompleteFor`, and the app's narrower offer: anybody for
 * themselves on what is theirs or anyone's; an admin also for any member,
 * and on somebody else's behalf only for one of the occurrence's assignees,
 * the way the app's "done for" picker offers it (household ADR-0001).
 */
function requireMayCompleteFor(
  access: AssistantMember,
  task: StoredTodo,
  occurrenceAssignees: readonly string[],
  forMemberId: string,
): void {
  if (forMemberId === access.memberId) {
    if (
      access.role === 'admin' ||
      task.assigneeIds.length === 0 ||
      task.assigneeIds.includes(access.memberId)
    ) {
      return;
    }
    throw new AssistantRefusal(
      'forbidden',
      'notYours',
      'This to-do is for somebody else; only a household admin can tick it off for them.',
    );
  }
  if (access.role !== 'admin') {
    throw new AssistantRefusal(
      'forbidden',
      'adminOnly',
      'Only a household admin can tick a to-do off on somebody else’s behalf.',
    );
  }
  if (occurrenceAssignees.length > 0 && !occurrenceAssignees.includes(forMemberId)) {
    throw new AssistantRefusal(
      'badRequest',
      'notAnAssignee',
      'That member is not one this to-do is for. Use one of its assignee_ids from list_tasks.',
    );
  }
}

/**
 * `complete_task` (assistants ADR-0007; todos ADR-0002, ADR-0003): ticks one
 * occurrence off with exactly the completion the app writes, or unticks it by
 * deleting that document, and lets `awardChorePoints` give or take back the
 * stars. A day the trigger would silently ignore is refused up front.
 */
export const completeTask: AssistantTool<typeof input, typeof output> = {
  name: 'complete_task',
  title: 'Tick off a to-do or chore',
  description:
    'Ticks one occurrence of a NestPrep to-do or chore off (done: true) or unticks it (done: false). task_id and date (YYYY-MM-DD) come from list_tasks; only today and the 7 days before it can be ticked, on a day the to-do really happens. For a child’s chore pass the child as for_member_id; leave it out when it was the member you act as. Only a household admin can tick off for somebody else. Stars: when you tick a starred chore for a child they get the stars at once, even if the chore asks for a grown-up’s check, because a grown-up is ticking it — so confirm with the member before ticking a starred chore for a child. Unticking takes those stars back.',
  scope: 'todos:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'todos:write', now);
    const today = todayFor(access, now);
    const forMemberId = args.for_member_id ?? access.memberId;
    await consumeWriteAllowance(store, principal, now);

    return store.runTransaction(async (transaction) => {
      const task = await readTask(transaction, store, principal.householdId, args.task_id);
      const routine = await routineOf(transaction, store, principal.householdId, task);
      const schedule = scheduleOf(task, routine);
      requireTickable(today, args.date, schedule, args.done);

      const completionId = completionIdOf(args.task_id, args.date);
      const ref = completionsOf(store, principal.householdId).doc(completionId);
      const snapshot = await transaction.get(ref);
      const existing = storedTodoCompletion.safeParse(snapshot.data()).data;
      const answer = { task_id: args.task_id, date: args.date, done: args.done };

      if (!args.done) {
        if (!snapshot.exists) {
          return { ...answer, changed: false, completed_for: null, stars: 0 };
        }
        const claim = storedClaim.safeParse(
          (await transaction.get(claimRef(store, principal.householdId, completionId))).data(),
        ).data;
        const stars = claim?.status === 'awarded' ? claim.points : 0;
        transaction.delete(ref);
        log(transaction, args.task_id, args.date);
        return { ...answer, changed: true, completed_for: null, stars };
      }

      await requireKnownMembers(transaction, store, principal.householdId, [forMemberId]);
      requireMayCompleteFor(access, task, schedule.assigneeIds, forMemberId);
      if (existing?.completedFor === forMemberId) {
        return { ...answer, changed: false, completed_for: forMemberId, stars: 0 };
      }
      if (snapshot.exists) {
        throw new AssistantRefusal(
          'conflict',
          'alreadyDone',
          `That occurrence is already ticked off${existing === undefined ? '' : ` for member ${existing.completedFor}`}. Untick it first (done: false) if it was somebody else.`,
        );
      }
      const stars = await starsFor(transaction, store, principal.householdId, task, forMemberId);
      transaction.set(ref, {
        taskId: args.task_id,
        occurrenceDate: args.date,
        completedBy: access.memberId,
        completedFor: forMemberId,
        completedAt: FieldValue.serverTimestamp(),
      });
      log(transaction, args.task_id, args.date);
      return { ...answer, changed: true, completed_for: forMemberId, stars };
    });

    function log(transaction: Transaction, id: string, date: string): void {
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'complete_task',
        [{ kind: 'taskCompletion', id: completionIdOf(id, date) }],
        now,
      );
    }
  },
};
