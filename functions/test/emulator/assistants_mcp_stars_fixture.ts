import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';

import { EMMA, HOUSEHOLD, PAT, SAM, TODAY, givenTheOakStreetNest } from './assistants_mcp_fixture';
import { adminDb } from './emulator_harness';

/**
 * The Oak Street household's stars (assistants ADR-0007, todos ADR-0003,
 * kid-routines ADR-0001), written in the shapes the app and the triggers
 * write: two children, Emma with stars, a streak and a chore waiting, Leo
 * with none; a reward shelf; a waiting request; and a school-morning
 * routine Emma has started and Leo has finished today. TODAY (2026-10-29)
 * is a Thursday.
 */

export const LEO = 'm-leo';
export const YESTERDAY = '2026-10-28';
export const SATURDAY = '2026-10-31';

export const ICE_CREAM = 'reward-ice-cream';
export const MOVIE = 'reward-movie';
export const WAITING_REQUEST = 'request-waiting';
export const TASK = 'task-bed';
export const CLAIM = `${TASK}_${YESTERDAY}`;
export const MORNING = 'routine-morning';
export const BEDTIME = 'routine-bedtime';

export const household = (): DocumentReference => adminDb().collection('households').doc(HOUSEHOLD);

const at = (iso: string): Timestamp => Timestamp.fromDate(new Date(iso));

export async function givenTheOakStreetStars(): Promise<void> {
  await givenTheOakStreetNest();
  const home = household();
  await adminDb().collection('appConfig').doc('flags').set({ kidRoutines: true }, { merge: true });
  await home.collection('members').doc(LEO).set({
    displayName: 'Leo Parker',
    color: 'mint',
    role: 'kid',
    claimedBy: null,
  });

  await home
    .collection('rewards')
    .doc(ICE_CREAM)
    .set({
      title: 'Ice cream',
      cost: 5,
      icon: 'iceCream',
      createdBy: PAT.member,
      createdAt: at('2026-10-01T08:00:00Z'),
    });
  await home
    .collection('rewards')
    .doc(MOVIE)
    .set({
      title: 'Movie night',
      cost: 30,
      icon: 'movie',
      createdBy: PAT.member,
      createdAt: at('2026-10-01T08:00:00Z'),
    });

  await home
    .collection('pointBalances')
    .doc(EMMA)
    .set({
      memberId: EMMA,
      balance: 12,
      earned: 20,
      spent: 8,
      streakDays: 3,
      bestStreak: 5,
      streakLastDay: YESTERDAY,
      updatedAt: at('2026-10-28T15:00:00Z'),
    });
  await home
    .collection('pointEntries')
    .doc('chore_old_1')
    .set({
      memberId: EMMA,
      delta: 20,
      kind: 'chore',
      sourceId: 'old',
      title: 'Tidy room',
      at: at('2026-10-27T15:00:00Z'),
    });
  await home
    .collection('pointEntries')
    .doc(`reward_${WAITING_REQUEST}`)
    .set({
      memberId: EMMA,
      delta: -8,
      kind: 'reward',
      sourceId: WAITING_REQUEST,
      title: 'Sleepover',
      at: at('2026-10-28T15:00:00Z'),
    });

  await home
    .collection('tasks')
    .doc(TASK)
    .set({
      title: 'Make your bed',
      note: null,
      dueDate: '2026-10-01',
      recurrence: { frequency: 'daily', interval: 1, weekdays: [], until: null },
      assigneeIds: [EMMA],
      createdBy: SAM.member,
      routineId: null,
      createdAt: at('2026-10-01T08:00:00Z'),
      points: 4,
      needsApproval: true,
    });
  await home
    .collection('taskCompletions')
    .doc(CLAIM)
    .set({
      taskId: TASK,
      occurrenceDate: YESTERDAY,
      completedBy: EMMA,
      completedFor: EMMA,
      completedAt: at('2026-10-28T07:00:00Z'),
    });
  await home
    .collection('pointClaims')
    .doc(CLAIM)
    .set({
      memberId: EMMA,
      taskId: TASK,
      occurrenceDate: YESTERDAY,
      title: 'Make your bed',
      points: 4,
      completedBy: EMMA,
      status: 'pending',
      round: 1,
      claimedAt: at('2026-10-28T07:00:00Z'),
      settledAt: null,
      settledBy: null,
    });

  await home
    .collection('rewardRequests')
    .doc(WAITING_REQUEST)
    .set({
      rewardId: 'reward-gone',
      memberId: EMMA,
      requestedBy: EMMA,
      requestedAt: at('2026-10-28T15:00:00Z'),
      title: 'Sleepover',
      cost: 8,
      icon: 'outing',
      status: 'waiting',
      refusal: null,
      settledAt: null,
      settledBy: null,
    });

  await home
    .collection('kidRoutines')
    .doc(MORNING)
    .set({
      name: 'School morning',
      slot: 'morning',
      kidIds: [EMMA, LEO],
      firstDate: '2026-10-01',
      recurrence: { frequency: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5], until: null },
      finishBy: 450,
      points: 3,
      inOrder: true,
      steps: [
        { id: 's1', title: 'Brush teeth', picture: 'brush-teeth', parts: [] },
        {
          id: 's2',
          title: 'Pack bag',
          note: 'Check the list',
          parts: [
            { id: 'p1', text: 'Lunch box', weekdays: [] },
            { id: 'p2', text: 'Swimming bag', picture: 'swim', weekdays: [3] },
          ],
        },
      ],
      createdBy: PAT.member,
      createdAt: at('2026-10-01T08:00:00Z'),
    });
  await home
    .collection('kidRoutines')
    .doc(BEDTIME)
    .set({
      name: 'Bedtime',
      slot: 'bedtime',
      kidIds: [EMMA],
      firstDate: '2026-10-01',
      recurrence: { frequency: 'daily', interval: 1, weekdays: [], until: null },
      finishBy: null,
      points: 0,
      steps: [{ id: 's1', title: 'Pyjamas', parts: [] }],
      createdBy: PAT.member,
      createdAt: at('2026-10-01T08:00:00Z'),
    });

  await home
    .collection('kidRoutineTicks')
    .doc(`${MORNING}_${EMMA}_${TODAY}`)
    .set({
      routineId: MORNING,
      kidId: EMMA,
      occurrenceDate: TODAY,
      doneStepIds: ['s1'],
      updatedBy: EMMA,
      updatedAt: at('2026-10-29T05:00:00Z'),
    });
  await home
    .collection('kidRoutineTicks')
    .doc(`${MORNING}_${LEO}_${TODAY}`)
    .set({
      routineId: MORNING,
      kidId: LEO,
      occurrenceDate: TODAY,
      doneStepIds: ['s1', 's2'],
      updatedBy: LEO,
      updatedAt: at('2026-10-29T05:00:00Z'),
    });
  await home.collection('kidRoutineAwards').doc(`${MORNING}_${LEO}_${TODAY}`).set({
    memberId: LEO,
    routineId: MORNING,
    occurrenceDate: TODAY,
    title: 'School morning',
    points: 3,
    status: 'awarded',
    round: 1,
  });
}

/** The document at [path] under the household, or an empty object. */
export async function stored(path: string): Promise<Record<string, unknown>> {
  return (await adminDb().doc(`households/${HOUSEHOLD}/${path}`).get()).data() ?? {};
}

/** Every activity line written so far, oldest first. */
export async function activityLines(): Promise<Record<string, unknown>[]> {
  const lines = await household().collection('assistantActivity').get();
  return lines.docs.map((doc) => doc.data());
}
