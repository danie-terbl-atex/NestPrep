import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';

import { weeklyOn, everyDay, type StoredRecurrence } from '../recurrence_shape';
import { EMMA, HOUSEHOLD, PAT, SAM } from './assistants_mcp_fixture';
import { adminDb } from './emulator_harness';

/**
 * The Oak Street household's to-dos as the app would have written them
 * (todos ADR-0001 to ADR-0003), on top of `givenTheOakStreetNest`: a daily
 * starred chore for Emma that Sam added, Pat's own one-off, an "anyone"
 * repeat, and Sam's Saturday laundry routine with a task in it.
 * Today is Thursday 2026-10-29 in Johannesburg.
 */

export const household = (): DocumentReference => adminDb().collection('households').doc(HOUSEHOLD);

export interface TaskSeed {
  readonly title: string;
  readonly note?: string | null;
  readonly dueDate: string;
  readonly recurrence?: StoredRecurrence | null;
  readonly assigneeIds?: string[];
  readonly createdBy: string;
  readonly routineId?: string | null;
  readonly points?: number;
  readonly needsApproval?: boolean;
  readonly picture?: string;
}

const CREATED = Timestamp.fromDate(new Date('2026-10-01T08:00:00Z'));

/** A task exactly as `Task.toJson` writes it. */
export async function givenTask(id: string, seed: TaskSeed): Promise<void> {
  await household()
    .collection('tasks')
    .doc(id)
    .set({
      title: seed.title,
      note: seed.note ?? null,
      dueDate: seed.dueDate,
      recurrence: seed.recurrence ?? null,
      assigneeIds: seed.assigneeIds ?? [],
      createdBy: seed.createdBy,
      routineId: seed.routineId ?? null,
      createdAt: CREATED,
      points: seed.points ?? 0,
      needsApproval: seed.needsApproval ?? false,
      ...(seed.picture === undefined ? {} : { picture: seed.picture }),
    });
}

export async function givenRoutine(
  id: string,
  seed: {
    name: string;
    firstDate: string;
    recurrence: StoredRecurrence | null;
    defaultAssigneeIds?: string[];
  },
): Promise<void> {
  await household()
    .collection('routines')
    .doc(id)
    .set({
      name: seed.name,
      firstDate: seed.firstDate,
      recurrence: seed.recurrence,
      defaultAssigneeIds: seed.defaultAssigneeIds ?? [],
      color: 'teal',
      createdBy: SAM.member,
      createdAt: CREATED,
    });
}

export async function givenCompletion(
  taskId: string,
  date: string,
  completedBy: string,
  completedFor: string = completedBy,
): Promise<void> {
  await household().collection('taskCompletions').doc(`${taskId}_${date}`).set({
    taskId,
    occurrenceDate: date,
    completedBy,
    completedFor,
    completedAt: CREATED,
  });
}

/** The to-dos every to-do test starts from. */
export async function givenOakStreetTodos(): Promise<void> {
  await givenTask('make-bed', {
    title: 'Make your bed',
    dueDate: '2026-10-01',
    recurrence: everyDay(),
    assigneeIds: [EMMA],
    createdBy: SAM.member,
    points: 2,
    needsApproval: true,
    picture: 'make-bed',
  });
  await givenTask('dentist-forms', {
    title: 'Dentist forms',
    note: 'Blue folder',
    dueDate: '2026-10-30',
    assigneeIds: [PAT.member],
    createdBy: PAT.member,
  });
  await givenTask('bins', {
    title: 'Bins out',
    dueDate: '2026-10-27',
    recurrence: weeklyOn([2]),
    createdBy: SAM.member,
  });
  await givenRoutine('laundry', {
    name: 'Laundry day',
    firstDate: '2026-10-31',
    recurrence: weeklyOn([6]),
    defaultAssigneeIds: [PAT.member],
  });
  await givenTask('fold-towels', {
    title: 'Fold towels',
    dueDate: '2026-10-20',
    createdBy: SAM.member,
    routineId: 'laundry',
  });
}

export async function stored(
  collection: 'tasks' | 'routines' | 'taskCompletions',
  id: string,
): Promise<Record<string, unknown> | undefined> {
  return (await household().collection(collection).doc(id).get()).data();
}

export async function activity(): Promise<Record<string, unknown>[]> {
  return (await household().collection('assistantActivity').get()).docs.map((doc) => doc.data());
}
