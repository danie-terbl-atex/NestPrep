import type { Firestore, Transaction } from 'firebase-admin/firestore';

import { isOccurrence, type StoredRecurrence } from '../../../../chore_points/occurrence_check';
import { todayIn } from '../../../../documents/expiry_schedule';
import { normalisedName } from '../../../../home_care/restock_decision';
import type { AssistantMember } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import {
  TODO_READ_LIMIT,
  routinesOf,
  storedTodo,
  storedTodoRoutine,
  tasksOf,
  type StoredTodo,
  type StoredTodoRoutine,
  type TaskFields,
} from './todo_documents';

/**
 * What an assistant's to-do write checks that the rules check for the same
 * client write, or that only a server can (todos ADR-0001, ADR-0003;
 * assistants ADR-0007): creator-or-admin on a task, admin-only on a routine,
 * a starred chore naming who earns it, a routine that exists, and a schedule
 * the app can expand.
 */

export function todayFor(access: AssistantMember, now: Date): string {
  return todayIn(access.household.timeZone, now);
}

export async function readTask(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  taskId: string,
): Promise<StoredTodo> {
  const snapshot = await transaction.get(tasksOf(store, householdId).doc(taskId));
  const parsed = storedTodo.safeParse(snapshot.data());
  if (!snapshot.exists || !parsed.success) {
    throw new AssistantRefusal(
      'notFound',
      'taskNotFound',
      'There is no to-do with that id. list_tasks gives the ids.',
    );
  }
  return parsed.data;
}

export async function readRoutine(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  routineId: string,
): Promise<StoredTodoRoutine> {
  const snapshot = await transaction.get(routinesOf(store, householdId).doc(routineId));
  const parsed = storedTodoRoutine.safeParse(snapshot.data());
  if (!snapshot.exists || !parsed.success) {
    throw new AssistantRefusal(
      'notFound',
      'routineNotFound',
      'There is no routine with that id. list_todo_routines gives the ids.',
    );
  }
  return parsed.data;
}

/** The rules' task edit and delete test: the task's creator, or an admin. */
export function requireMayChangeTask(access: AssistantMember, stored: StoredTodo): void {
  if (access.role === 'admin' || stored.createdBy === access.memberId) return;
  throw new AssistantRefusal(
    'forbidden',
    'notTheCreator',
    'Only the person who added this to-do, or a household admin, can change or delete it.',
  );
}

/** The rules' routine test: a routine moves every task in it, so only an admin writes one. */
export function requireAdmin(access: AssistantMember): void {
  if (access.role === 'admin') return;
  throw new AssistantRefusal(
    'forbidden',
    'adminOnly',
    'Only a household admin can add, change or delete a routine in NestPrep.',
  );
}

/** Refuses a repeat that ends before its first day. */
export function requireRepeatFits(firstDate: string, rule: StoredRecurrence | null): void {
  const until = rule?.until ?? null;
  if (until === null || until >= firstDate) return;
  throw new AssistantRefusal(
    'badRequest',
    'untilBeforeDate',
    'A repeat cannot end before its first day.',
  );
}

/** The rules' `choreStarsAreValid`: a starred chore names the children who earn it. */
export function requireStarsFit(fields: TaskFields): void {
  if (fields.points === 0 || fields.assigneeIds.length > 0) return;
  throw new AssistantRefusal(
    'badRequest',
    'starsNeedAssignee',
    'A chore worth stars must name the child (or children) who earn them in assignee_ids.',
  );
}

/**
 * A task as the app saves it: a chore worth nothing has nothing to check, and
 * a task in a routine keeps no repeat of its own (todos ADR-0001, ADR-0003).
 */
export function asTheAppSavesIt(fields: TaskFields): TaskFields {
  return {
    ...fields,
    recurrence: fields.routineId === null ? fields.recurrence : null,
    needsApproval: fields.points > 0 && fields.needsApproval,
  };
}

/**
 * A task's schedule once its routine has had its say (todos ADR-0001): the
 * routine's when it still exists, the task's own otherwise, with the
 * routine's default assignees when the task names none.
 */
export function scheduleOf(
  task: StoredTodo,
  routine: StoredTodoRoutine | undefined,
): { firstDate: string; rule: StoredRecurrence | null; assigneeIds: readonly string[] } {
  if (routine === undefined) {
    return { firstDate: task.dueDate, rule: task.recurrence, assigneeIds: task.assigneeIds };
  }
  return {
    firstDate: routine.firstDate,
    rule: routine.recurrence,
    assigneeIds: task.assigneeIds.length === 0 ? routine.defaultAssigneeIds : task.assigneeIds,
  };
}

/**
 * Tasks already there under the same normalised title that would land on
 * [fields]' day: the same due date, the same routine, or a schedule that has
 * an occurrence on it.
 */
export async function sameTasksAs(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  fields: TaskFields,
): Promise<string[]> {
  const key = normalisedName(fields.title);
  const [tasks, routines] = await Promise.all([
    transaction.get(tasksOf(store, householdId).limit(TODO_READ_LIMIT)),
    transaction.get(routinesOf(store, householdId).limit(TODO_READ_LIMIT)),
  ]);
  const routineById = routinesById(routines.docs);
  return tasks.docs.flatMap((doc) => {
    const task = storedTodo.safeParse(doc.data());
    if (!task.success || normalisedName(task.data.title) !== key) return [];
    if (fields.routineId !== null && task.data.routineId === fields.routineId) return [doc.id];
    if (task.data.dueDate === fields.dueDate) return [doc.id];
    const routine = task.data.routineId === null ? undefined : routineById[task.data.routineId];
    const schedule = scheduleOf(task.data, routine);
    return isOccurrence(schedule.firstDate, schedule.rule, fields.dueDate) ? [doc.id] : [];
  });
}

/** Routine documents by id, those that do not parse left out (`BE-10`). */
export function routinesById(
  docs: readonly { id: string; data: () => unknown }[],
): Record<string, StoredTodoRoutine | undefined> {
  return Object.fromEntries(
    docs.flatMap((doc) => {
      const routine = storedTodoRoutine.safeParse(doc.data());
      return routine.success ? [[doc.id, routine.data] as const] : [];
    }),
  );
}

export function refuseDuplicateTask(
  title: string,
  date: string,
  existing: readonly string[],
): never {
  throw new AssistantRefusal(
    'conflict',
    'possible_duplicate',
    `possible_duplicate: "${title}" is already a to-do on ${date} (task ${existing.join(', ')}). ` +
      'If the member really wants a second one, call create_task again with confirm_duplicate: true; otherwise use that task.',
  );
}
