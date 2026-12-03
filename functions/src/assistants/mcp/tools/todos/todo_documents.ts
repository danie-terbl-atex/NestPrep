import {
  FieldValue,
  type CollectionReference,
  type DocumentData,
  type Firestore,
} from 'firebase-admin/firestore';
import { z } from 'zod';

import { storedRoutine, storedTask } from '../../../../chore_points/point_documents';
import { ROUTINES, TASKS, TASK_COMPLETIONS } from '../../../../chore_points/point_refs';
import type { StoredRecurrence } from '../../../../chore_points/occurrence_check';
import { HOME_COLORS } from '../../../../coparent/schedule_schema';
import { householdRef } from '../../../../household/documents';
import { toolRecurrence } from '../../event_documents';

/**
 * The to-do documents as the app writes and reads them (todos ADR-0001 to
 * ADR-0005; assistants ADR-0007): `tasks/{id}` in the keys the Dart
 * `Task.toJson` writes, `routines/{id}` in `Routine.toJson`'s, and
 * `taskCompletions/{taskId}_{date}` in `TaskCompletion.toJson`'s. No
 * provenance key on any of them: the rules' `hasOnly` would refuse it.
 */

/** As many tasks and routines as the app's own board reads (`TodoRepository.taskLimit`). */
export const TODO_READ_LIMIT = 500;

/** Every key a task document carries; `picture` only when there is one, as Dart leaves it out. */
export const TASK_KEYS = [
  'title',
  'note',
  'dueDate',
  'recurrence',
  'assigneeIds',
  'createdBy',
  'routineId',
  'createdAt',
  'points',
  'needsApproval',
  'picture',
] as const;

/** The keys the creator or an admin may change: the rules' `onlyChanged` list. */
export const TASK_EDITABLE_KEYS = [
  'title',
  'note',
  'dueDate',
  'recurrence',
  'assigneeIds',
  'routineId',
  'points',
  'needsApproval',
  'picture',
] as const;

export const ROUTINE_KEYS = [
  'name',
  'firstDate',
  'recurrence',
  'defaultAssigneeIds',
  'color',
  'createdBy',
  'createdAt',
] as const;

export const ROUTINE_EDITABLE_KEYS = [
  'name',
  'firstDate',
  'recurrence',
  'defaultAssigneeIds',
  'color',
] as const;

export const COMPLETION_KEYS = [
  'taskId',
  'occurrenceDate',
  'completedBy',
  'completedFor',
  'completedAt',
] as const;

/** The member palette, the `MemberColor` names a routine is drawn in. */
export const ROUTINE_COLORS = HOME_COLORS;
export type RoutineColor = (typeof ROUTINE_COLORS)[number];

/** A task as stored, with what the app shows beside its schedule. */
export const storedTodo = storedTask.extend({
  note: z.string().nullable().catch(null).default(null),
  createdBy: z.string(),
  picture: z.string().nullable().catch(null).default(null),
});
export type StoredTodo = z.infer<typeof storedTodo>;

export const storedTodoRoutine = storedRoutine.extend({
  name: z.string(),
  color: z.enum(ROUTINE_COLORS).catch('violet').default('violet'),
  createdBy: z.string().catch('').default(''),
});
export type StoredTodoRoutine = z.infer<typeof storedTodoRoutine>;

export const storedTodoCompletion = z.object({
  taskId: z.string(),
  occurrenceDate: z.string(),
  completedBy: z.string(),
  completedFor: z.string(),
});

/** What a task says, in the keys its creator or an admin may change. */
export interface TaskFields {
  readonly title: string;
  readonly note: string | null;
  readonly dueDate: string;
  readonly recurrence: StoredRecurrence | null;
  readonly assigneeIds: readonly string[];
  readonly routineId: string | null;
  readonly points: number;
  readonly needsApproval: boolean;
  readonly picture: string | null;
}

export interface RoutineFields {
  readonly name: string;
  readonly firstDate: string;
  readonly recurrence: StoredRecurrence | null;
  readonly defaultAssigneeIds: readonly string[];
  readonly color: RoutineColor;
}

export function taskFieldsOf(stored: StoredTodo): TaskFields {
  return {
    title: stored.title,
    note: stored.note,
    dueDate: stored.dueDate,
    recurrence: stored.recurrence,
    assigneeIds: stored.assigneeIds,
    routineId: stored.routineId,
    points: stored.points,
    needsApproval: stored.needsApproval,
    picture: stored.picture,
  };
}

export function routineFieldsOf(stored: StoredTodoRoutine): RoutineFields {
  return {
    name: stored.name,
    firstDate: stored.firstDate,
    recurrence: stored.recurrence,
    defaultAssigneeIds: stored.defaultAssigneeIds,
    color: stored.color,
  };
}

/** The editable half of a task as `Task.toJson` writes it: no picture key when there is none. */
export function taskData(fields: TaskFields): DocumentData {
  return {
    title: fields.title,
    note: fields.note,
    dueDate: fields.dueDate,
    recurrence: fields.recurrence === null ? null : { ...fields.recurrence },
    assigneeIds: [...fields.assigneeIds],
    routineId: fields.routineId,
    points: fields.points,
    needsApproval: fields.needsApproval,
    ...(fields.picture === null ? {} : { picture: fields.picture }),
  };
}

export function routineData(fields: RoutineFields): DocumentData {
  return {
    name: fields.name,
    firstDate: fields.firstDate,
    recurrence: fields.recurrence === null ? null : { ...fields.recurrence },
    defaultAssigneeIds: [...fields.defaultAssigneeIds],
    color: fields.color,
  };
}

function changedKeys<Key extends string>(
  keys: readonly Key[],
  was: DocumentData,
  now: DocumentData,
): Key[] {
  return keys.filter((key) => JSON.stringify(was[key]) !== JSON.stringify(now[key]));
}

/**
 * Only the task keys whose stored value moves, so the write is the rules'
 * `onlyChanged`. A picture taken away is deleted, never written as null, the
 * way the app's edit does it.
 */
export function taskChanges(before: TaskFields, after: TaskFields): DocumentData {
  const now = taskData(after);
  return Object.fromEntries(
    changedKeys(TASK_EDITABLE_KEYS, taskData(before), now).map((key) => [
      key,
      key === 'picture' && after.picture === null ? FieldValue.delete() : now[key],
    ]),
  );
}

export function routineChanges(before: RoutineFields, after: RoutineFields): DocumentData {
  const now = routineData(after);
  return Object.fromEntries(
    changedKeys(ROUTINE_EDITABLE_KEYS, routineData(before), now).map((key) => [key, now[key]]),
  );
}

export function tasksOf(store: Firestore, householdId: string): CollectionReference {
  return householdRef(store, householdId).collection(TASKS);
}

export function routinesOf(store: Firestore, householdId: string): CollectionReference {
  return householdRef(store, householdId).collection(ROUTINES);
}

export function completionsOf(store: Firestore, householdId: string): CollectionReference {
  return householdRef(store, householdId).collection(TASK_COMPLETIONS);
}

export function completionIdOf(taskId: string, date: string): string {
  return `${taskId}_${date}`;
}

/** A task as a tool answers with it. */
export const toolTask = z.object({
  id: z.string(),
  title: z.string(),
  note: z.string().nullable(),
  due_date: z.string().describe('Its own first (or only) day, YYYY-MM-DD.'),
  recurrence: toolRecurrence
    .nullable()
    .describe('Its own repeat; a routine’s wins when it has one.'),
  assignee_ids: z.array(z.string()).describe('Empty means anyone.'),
  routine_id: z.string().nullable(),
  points: z.number().int(),
  needs_approval: z.boolean(),
  picture: z.string().nullable(),
  created_by: z.string(),
});
export type ToolTask = z.infer<typeof toolTask>;

export function toToolTask(id: string, fields: TaskFields, createdBy: string): ToolTask {
  return {
    id,
    title: fields.title,
    note: fields.note,
    due_date: fields.dueDate,
    recurrence: fields.recurrence === null ? null : { ...fields.recurrence },
    assignee_ids: [...fields.assigneeIds],
    routine_id: fields.routineId,
    points: fields.points,
    needs_approval: fields.needsApproval,
    picture: fields.picture,
    created_by: createdBy,
  };
}

/** A routine as a tool answers with it. */
export const toolRoutine = z.object({
  id: z.string(),
  name: z.string(),
  first_date: z.string(),
  recurrence: toolRecurrence.nullable(),
  default_assignee_ids: z.array(z.string()),
  color: z.string(),
});
export type ToolRoutine = z.infer<typeof toolRoutine>;

export function toToolRoutine(id: string, fields: RoutineFields): ToolRoutine {
  return {
    id,
    name: fields.name,
    first_date: fields.firstDate,
    recurrence: fields.recurrence === null ? null : { ...fields.recurrence },
    default_assignee_ids: [...fields.defaultAssigneeIds],
    color: fields.color,
  };
}
