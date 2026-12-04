import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';

import { isOccurrence } from '../chore_points/occurrence_check';
import { storedRoutine, storedTask } from '../chore_points/point_documents';
import { completionRef, routineRef, taskRef } from '../chore_points/point_refs';
import { frameKidRoutineShape, frameKidRoutineTickShape } from '../frames/frame_kid_routines';
import { inTickReach, nextTicks } from '../frames/frame_ticks';
import { parseInput } from '../household/parse_input';
import { KID_ROUTINES, KID_ROUTINE_TICKS } from '../kid_routines/routine_refs';
import { choreOccurrencesOn } from '../notifications/day_occurrences';
import { completionKey } from '../notifications/digest_reads';
import { readFlag } from '../shared/feature_flags';
import { db } from '../shared/firestore';
import { type LinkedPerch, readLinkedPerch } from './perch_access';
import { parsed } from './perch_documents';
import { refusePerch } from './perch_errors';
import { PERCH_DEVICE_OPTIONS, PERCH_TICK_PER_CREDENTIAL } from './perch_policy';
import { type TickKidItemInput, tickKidItemInput } from './perch_schemas';

export type TickKidItemResult = { status: 'unlinked' } | { status: 'linked'; done: boolean };

export const tickKidItem = onCall(
  PERCH_DEVICE_OPTIONS,
  async (request): Promise<TickKidItemResult> => {
    const input = parseInput(tickKidItemInput, request.data);
    const store = db();
    const linked = await readLinkedPerch(store, input.secret, PERCH_TICK_PER_CREDENTIAL);
    if (linked === null) return { status: 'unlinked' };
    if (!inTickReach(input.date, linked.clock.date)) throw refusePerch('itemOutOfReach');
    const tick = input.kind === 'chore' ? tickChore : tickRoutine;
    return { status: 'linked', done: await tick(store, linked, input) };
  },
);

async function tickChore(
  store: Firestore,
  { home, memberId }: LinkedPerch,
  input: TickKidItemInput,
): Promise<boolean> {
  const task = parsed(storedTask, (await taskRef(store, home.id, input.id).get()).data());
  if (task === null) throw refusePerch('itemNotFound');
  const routine =
    task.routineId === null
      ? null
      : parsed(storedRoutine, (await routineRef(store, home.id, task.routineId).get()).data());
  const routines = task.routineId === null || routine === null ? {} : { [task.routineId]: routine };
  const [chore] = choreOccurrencesOn(input.date, [{ id: input.id, task }], routines);
  if (chore === undefined || !chore.assigneeIds.includes(memberId)) {
    throw refusePerch('itemNotFound');
  }

  const ref = completionRef(store, home.id, completionKey(input.id, input.date));
  return store.runTransaction(async (transaction) => {
    const existing = (await transaction.get(ref)).data();
    if (!input.done) {
      if (existing === undefined) return false;
      if (existing['completedFor'] !== memberId) throw refusePerch('itemNotFound');
      transaction.delete(ref);
      return false;
    }
    if (existing !== undefined) return true;
    transaction.set(ref, {
      taskId: input.id,
      occurrenceDate: input.date,
      completedBy: memberId,
      completedFor: memberId,
      completedAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
}

async function tickRoutine(
  store: Firestore,
  { home, memberId }: LinkedPerch,
  input: TickKidItemInput,
): Promise<boolean> {
  if (!(await readFlag(store, 'kidRoutines'))) throw refusePerch('itemNotFound');
  const routine = parsed(
    frameKidRoutineShape,
    (await home.collection(KID_ROUTINES).doc(input.id).get()).data(),
  );
  const step = input.step ?? null;
  const stepIds = routine?.steps.map((each) => each.id) ?? [];
  if (
    routine === null ||
    !routine.kidIds.includes(memberId) ||
    stepIds.length === 0 ||
    !isOccurrence(routine.firstDate, routine.recurrence, input.date) ||
    (step !== null && !stepIds.includes(step))
  ) {
    throw refusePerch('itemNotFound');
  }

  const ref = home.collection(KID_ROUTINE_TICKS).doc(`${input.id}_${memberId}_${input.date}`);
  return store.runTransaction(async (transaction) => {
    const ticked = parsed(frameKidRoutineTickShape, (await transaction.get(ref)).data());
    const doneStepIds = nextTicks(stepIds, ticked?.doneStepIds ?? [], step, input.done);
    transaction.set(ref, {
      routineId: input.id,
      kidId: memberId,
      occurrenceDate: input.date,
      doneStepIds,
      updatedBy: memberId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return doneStepIds.length === stepIds.length;
  });
}
