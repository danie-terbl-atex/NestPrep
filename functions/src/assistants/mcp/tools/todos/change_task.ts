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
  readTask,
  requireMayChangeTask,
  requireRepeatFits,
  requireStarsFit,
} from './todo_checks';
import {
  taskChanges,
  taskFieldsOf,
  tasksOf,
  toToolTask,
  toolTask,
  type TaskFields,
} from './todo_documents';
import {
  assigneeIds,
  needsApproval,
  routineId,
  taskId,
  taskNote,
  taskPicture,
  taskPoints,
  taskTitle,
} from './todo_inputs';

const updateInput = z.strictObject({
  task_id: taskId,
  title: taskTitle.optional(),
  due_date: calendarDate
    .optional()
    .describe('Move it to this day, YYYY-MM-DD; for a repeating to-do, its first day.'),
  note: taskNote.nullable().optional().describe('New note; null or "" removes it.'),
  recurrence: recurrenceInput
    .nullable()
    .optional()
    .describe('The new repeat rule, or null to make it a one-off. Not for a to-do in a routine.'),
  assignee_ids: assigneeIds.optional(),
  routine_id: routineId
    .nullable()
    .optional()
    .describe(
      'Move it into this routine (from list_todo_routines), or null to take it out of its routine.',
    ),
  points: taskPoints.optional(),
  needs_approval: needsApproval.optional(),
  picture: taskPicture.nullable().optional().describe('A picture id, or null to take it off.'),
});

type UpdateArgs = z.output<typeof updateInput>;

function asksForAChange(args: UpdateArgs): boolean {
  return [
    args.title,
    args.due_date,
    args.note,
    args.recurrence,
    args.assignee_ids,
    args.routine_id,
    args.points,
    args.needs_approval,
    args.picture,
  ].some((value) => value !== undefined);
}

function noteAfter(current: string | null, asked: string | null | undefined): string | null {
  if (asked === undefined) return current;
  return asked === null || asked === '' ? null : asked;
}

/** The task as it reads once the asked changes are applied to [current]. */
function changedFields(current: TaskFields, args: UpdateArgs): TaskFields {
  const routineIdAfter = args.routine_id === undefined ? current.routineId : args.routine_id;
  if (routineIdAfter !== null && args.recurrence !== undefined && args.recurrence !== null) {
    throw new AssistantRefusal(
      'badRequest',
      'recurrenceWithRoutine',
      'A to-do in a routine follows the routine’s schedule. Take it out of the routine (routine_id: null) to give it its own repeat.',
    );
  }
  return asTheAppSavesIt({
    title: args.title ?? current.title,
    note: noteAfter(current.note, args.note),
    dueDate: args.due_date ?? current.dueDate,
    recurrence: args.recurrence === undefined ? current.recurrence : storedRuleOf(args.recurrence),
    assigneeIds:
      args.assignee_ids === undefined ? current.assigneeIds : [...new Set(args.assignee_ids)],
    routineId: routineIdAfter,
    points: args.points ?? current.points,
    needsApproval: args.needs_approval ?? current.needsApproval,
    picture: args.picture === undefined ? current.picture : args.picture,
  });
}

const updateOutput = z.object({
  changed: z.array(z.string()).describe('The stored keys that moved; empty when nothing did.'),
  task: toolTask.describe('The to-do as it now reads.'),
});

/**
 * `update_task` (assistants ADR-0007; todos ADR-0001, ADR-0003): the creator
 * or an admin changes a task, as the rules allow, in only the keys whose
 * stored value moves — so a key another app build wrote survives — with the
 * same star, routine and member checks `create_task` makes.
 */
export const updateTask: AssistantTool<typeof updateInput, typeof updateOutput> = {
  name: 'update_task',
  title: 'Change a to-do or chore',
  description:
    'Changes a to-do or chore in NestPrep: its title, note, due date (YYYY-MM-DD), repeat, who it is for, its routine, its stars, whether a grown-up checks it, or its picture. Only send the fields that change; task_id comes from list_tasks or create_task. A to-do in a routine follows the routine’s schedule, so it takes no repeat of its own. A chore worth stars must name the child or children who earn them. Changing the due date or repeat moves every future occurrence; what was already ticked off stays. Only the member who added the to-do, or a household admin, can change it.',
  scope: 'todos:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  input: updateInput,
  output: updateOutput,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'todos:write', now);
    if (!asksForAChange(args)) {
      throw new AssistantRefusal('badRequest', 'nothingToChange', 'Say what to change.');
    }
    await consumeWriteAllowance(store, principal, now);

    return store.runTransaction(async (transaction) => {
      const stored = await readTask(transaction, store, principal.householdId, args.task_id);
      requireMayChangeTask(access, stored);
      const current = taskFieldsOf(stored);
      const after = changedFields(current, args);
      requireRepeatFits(after.dueDate, after.recurrence);
      requireStarsFit(after);
      if (args.assignee_ids !== undefined) {
        await requireKnownMembers(transaction, store, principal.householdId, after.assigneeIds);
      }
      if (args.routine_id !== undefined && after.routineId !== null) {
        await readRoutine(transaction, store, principal.householdId, after.routineId);
      }
      const changes = taskChanges(current, after);
      if (Object.keys(changes).length > 0) {
        transaction.update(tasksOf(store, principal.householdId).doc(args.task_id), changes);
        recordActivity(
          transaction,
          store,
          { principal, memberId: access.memberId },
          'update_task',
          [{ kind: 'task', id: args.task_id }],
          now,
        );
      }
      return {
        changed: Object.keys(changes),
        task: toToolTask(args.task_id, after, stored.createdBy),
      };
    });
  },
};

const deleteInput = z.strictObject({ task_id: taskId });

const deleteOutput = z.object({
  deleted: z.literal(true),
  task_id: z.string(),
  title: z.string(),
  note: z
    .string()
    .describe('What deleting it did not undo, to pass on to the member when it matters.'),
});

/**
 * `delete_task` (assistants ADR-0007; todos ADR-0001, ADR-0003): the creator
 * or an admin deletes a task, as the rules allow. Its completions and any
 * stars they earned stay where they are, as when the app deletes one.
 */
export const deleteTask: AssistantTool<typeof deleteInput, typeof deleteOutput> = {
  name: 'delete_task',
  title: 'Delete a to-do or chore',
  description:
    'Deletes a to-do or chore from NestPrep, every occurrence of it if it repeats; task_id comes from list_tasks. Only the member who added it, or a household admin, can delete it. What was already ticked off stays in the history, and stars a child already earned for it are not taken back. Confirm with the member before deleting a repeating to-do or a chore worth stars.',
  scope: 'todos:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  input: deleteInput,
  output: deleteOutput,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'todos:write', now);
    await consumeWriteAllowance(store, principal, now);

    return store.runTransaction(async (transaction) => {
      const stored = await readTask(transaction, store, principal.householdId, args.task_id);
      requireMayChangeTask(access, stored);
      transaction.delete(tasksOf(store, principal.householdId).doc(args.task_id));
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'delete_task',
        [{ kind: 'task', id: args.task_id }],
        now,
      );
      return {
        deleted: true as const,
        task_id: args.task_id,
        title: stored.title,
        note: 'Occurrences already ticked off stay in the history, and stars already earned for it are kept.',
      };
    });
  },
};
