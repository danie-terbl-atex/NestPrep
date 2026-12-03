import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';

import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import { requireKnownMembers } from '../../calendar_checks';
import { storedRuleOf } from '../../event_documents';
import type { AssistantTool } from '../../tool';
import { calendarDate, recurrenceInput } from '../../validators';
import {
  asTheAppSavesIt,
  readRoutine,
  refuseDuplicateTask,
  requireRepeatFits,
  requireStarsFit,
  sameTasksAs,
  todayFor,
} from './todo_checks';
import { taskData, tasksOf, toToolTask, toolTask, type TaskFields } from './todo_documents';
import {
  assigneeIds,
  needsApproval,
  routineId,
  taskNote,
  taskPicture,
  taskPoints,
  taskTitle,
} from './todo_inputs';

const input = z.strictObject({
  title: taskTitle.describe('What to do, as the family would write it: "Take the bins out".'),
  due_date: calendarDate
    .optional()
    .describe(
      'The day it is due, YYYY-MM-DD, in the household time zone; for a repeating to-do, the first day. Leave out for today.',
    ),
  note: taskNote.optional().describe('Anything else worth knowing.'),
  recurrence: recurrenceInput
    .optional()
    .describe('How it repeats. Leave out for a one-off, and always when routine_id is given.'),
  assignee_ids: assigneeIds.default([]),
  routine_id: routineId
    .optional()
    .describe(
      'Put it in this routine (from list_todo_routines): it then follows the routine’s schedule.',
    ),
  points: taskPoints.default(0),
  needs_approval: needsApproval.default(false),
  picture: taskPicture.optional(),
  confirm_duplicate: z
    .boolean()
    .default(false)
    .describe(
      'Set true only after a possible_duplicate refusal, when the member confirms it is a second to-do.',
    ),
});

const output = z.object({ task: toolTask });

/**
 * `create_task` (assistants ADR-0007; todos ADR-0001, ADR-0003, ADR-0005):
 * writes exactly the task the app writes, in the caller's member's name and
 * the server's time, with the checks the rules make — stars from 0 to 100
 * naming who earns them, a picture id in the rules' pattern — and the ones
 * only a server can: members of this household, a routine that exists, and
 * the same title on the same day refused as `possible_duplicate` until the
 * member confirms it.
 */
export const createTask: AssistantTool<typeof input, typeof output> = {
  name: 'create_task',
  title: 'Add a to-do or chore',
  description:
    'Adds a to-do (or a child’s chore) to the NestPrep household, as the member this connection belongs to. Call get_household first for member ids and today’s date. due_date is YYYY-MM-DD in the household time zone (today when left out); give a recurrence for something that repeats, or routine_id to put it in a routine, whose schedule it then follows. assignee_ids empty means anyone. points (0–100) makes it a chore that earns stars: stars only go to kids, so a starred chore must name the child or children in assignee_ids; needs_approval makes a grown-up check it first. If a to-do with the same title is already on that day the call is refused with possible_duplicate: ask the member, then call again with confirm_duplicate: true only if they want a second one. Returns the saved to-do.',
  scope: 'todos:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'todos:write', now);
    if (args.routine_id !== undefined && args.recurrence !== undefined) {
      throw new AssistantRefusal(
        'badRequest',
        'recurrenceWithRoutine',
        'A to-do in a routine follows the routine’s schedule. Leave recurrence out, or leave routine_id out.',
      );
    }
    const fields: TaskFields = asTheAppSavesIt({
      title: args.title,
      note: args.note === undefined || args.note === '' ? null : args.note,
      dueDate: args.due_date ?? todayFor(access, now),
      recurrence: storedRuleOf(args.recurrence ?? null),
      assigneeIds: [...new Set(args.assignee_ids)],
      routineId: args.routine_id ?? null,
      points: args.points,
      needsApproval: args.needs_approval,
      picture: args.picture ?? null,
    });
    requireRepeatFits(fields.dueDate, fields.recurrence);
    requireStarsFit(fields);
    await consumeWriteAllowance(store, principal, now);

    const ref = tasksOf(store, principal.householdId).doc();
    await store.runTransaction(async (transaction) => {
      await requireKnownMembers(transaction, store, principal.householdId, fields.assigneeIds);
      if (fields.routineId !== null) {
        await readRoutine(transaction, store, principal.householdId, fields.routineId);
      }
      if (!args.confirm_duplicate) {
        const existing = await sameTasksAs(transaction, store, principal.householdId, fields);
        if (existing.length > 0) refuseDuplicateTask(fields.title, fields.dueDate, existing);
      }
      transaction.set(ref, {
        ...taskData(fields),
        createdBy: access.memberId,
        createdAt: FieldValue.serverTimestamp(),
      });
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'create_task',
        [{ kind: 'task', id: ref.id }],
        now,
      );
    });
    return { task: toToolTask(ref.id, fields, access.memberId) };
  },
};
