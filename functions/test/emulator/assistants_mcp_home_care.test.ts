import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { beforeEach, describe, expect, it } from 'vitest';

import { ASSISTANT_SCOPES } from '../../src/assistants/assistant_scopes';
import {
  PLACEHOLDER_HEIGHT,
  PLACEHOLDER_JPEG,
  PLACEHOLDER_WIDTH,
} from '../../src/assistants/mcp/tools/home_care/before_photo';
import {
  createCleaningJobWith,
  deleteCleaningJobWith,
  listCleaningJobs,
  reviewCleaningJob,
  updateCleaningJob,
} from '../../src/assistants/mcp/tools/home_care/cleaning_jobs';
import {
  deleteCleaningRoutine,
  listCleaningRoutines,
  saveCleaningRoutine,
  tickCleaningRoutine,
} from '../../src/assistants/mcp/tools/home_care/cleaning_routines';
import { getHomeCareDay } from '../../src/assistants/mcp/tools/home_care/get_home_care_day';
import { listHelperShifts } from '../../src/assistants/mcp/tools/home_care/helper_shifts';
import {
  JOB_CREATE_KEYS,
  JOB_EVENT_KEYS,
  PRODUCT_STOCK_KEYS,
  ROUTINE_CREATE_KEYS,
  ROUTINE_TICK_KEYS,
} from '../../src/assistants/mcp/tools/home_care/home_care_documents';
import {
  listHomeProducts,
  setProductStock,
} from '../../src/assistants/mcp/tools/home_care/home_products';
import {
  EMMA,
  HOUSEHOLD,
  NOW,
  PAT,
  SAM,
  STRANGER,
  THANDI,
  acceptingOnly,
  bearer,
  exchange,
  modern,
  principalFor,
  rpc,
} from './assistants_mcp_fixture';
import {
  BATHROOM,
  BATH_ROUTINE,
  DONE_JOB,
  ELM_ROOM,
  JIK,
  KITCHEN,
  KITCHEN_ROUTINE,
  LATE_JOB,
  OVEN_JOB,
  RecordingObjects,
  SPRAY,
  WINDOWS_JOB,
  ZODWA,
  givenOakStreetHomeCare,
  givenTheFlags,
} from './assistants_mcp_home_care_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * The home-care tools against a real Firestore (assistants ADR-0007;
 * home-care ADR-0001 to ADR-0007): the documents the app writes, in the
 * caller's member's name, a job's revision and event moved together, every
 * refusal the rules would give, one activity line per write, and Storage
 * through a recording fake.
 */

const household = (): DocumentReference => adminDb().collection('households').doc(HOUSEHOLD);
const job = (id: string): DocumentReference => household().collection('homeCareJobs').doc(id);
const sam = principalFor(SAM);
const readOnly = principalFor(
  SAM,
  ASSISTANT_SCOPES.filter((scope) => scope !== 'homecare:write'),
);

async function data(ref: DocumentReference): Promise<Record<string, unknown>> {
  return (await ref.get()).data() ?? {};
}

async function activity(): Promise<{ tool: string; kind: string; id: string }[]> {
  const lines = await household().collection('assistantActivity').get();
  return lines.docs.map((doc) => {
    const target = doc.get('target') as { kind: string; id: string };
    return { tool: doc.get('tool') as string, kind: target.kind, id: target.id };
  });
}

let objects: RecordingObjects;
let createCleaningJob: ReturnType<typeof createCleaningJobWith>;
let deleteCleaningJob: ReturnType<typeof deleteCleaningJobWith>;

beforeEach(async () => {
  await clearFirestore();
  await givenOakStreetHomeCare();
  objects = new RecordingObjects();
  createCleaningJob = createCleaningJobWith(() => objects);
  deleteCleaningJob = deleteCleaningJobWith(() => objects);
});

const NEW_JOB = {
  title: 'Clean the fridge',
  room_id: KITCHEN,
  helper_id: THANDI.member,
  due_date: '2026-10-30',
  steps: ['Empty the shelves', 'Wipe inside'],
  note: 'Use the cloth by the sink',
  product_ids: [JIK],
};

describe('get_home_care_day', () => {
  it("is today's rooms, routines with their ticks, jobs due and overdue, and who is on shift", async () => {
    const day = await getHomeCareDay.run(adminDb(), sam, {}, NOW);
    expect(day.date).toBe('2026-10-29');
    expect(day.rooms.map((room) => room.id).sort()).toEqual([BATHROOM, KITCHEN]);
    expect(day.routines.map((routine) => routine.id)).toEqual([KITCHEN_ROUTINE]);
    expect(day.routines[0]?.items.map((item) => [item.id, item.done])).toEqual([
      ['i1', false],
      ['i2', true],
      ['i3', false],
    ]);
    expect(day.routines[0]).toMatchObject({ room: 'Kitchen', helper: 'Thandi', done_count: 1 });
    expect(day.jobs.map((each) => each.id).sort()).toEqual(
      [LATE_JOB, OVEN_JOB, WINDOWS_JOB].sort(),
    );
    expect(day.jobs.find((each) => each.id === LATE_JOB)?.overdue).toBe(true);
    expect(day.jobs.find((each) => each.id === OVEN_JOB)).toMatchObject({
      steps_done: 1,
      status: 'assigned',
      room: 'Kitchen',
      helper: 'Thandi',
    });
    expect(day.on_shift).toEqual([
      { helper_id: THANDI.member, helper: 'Thandi', since_date: '2026-10-29', since_time: '07:00' },
    ]);
    expect(day.truncated).toBe(false);
  });

  it('another day shows that day; switched-off parts are left out', async () => {
    const monday = await getHomeCareDay.run(adminDb(), sam, { date: '2026-10-26' }, NOW);
    expect(monday.routines.map((routine) => routine.id).sort()).toEqual(
      [BATH_ROUTINE, KITCHEN_ROUTINE].sort(),
    );
    await givenTheFlags({ homeCareRoutines: false, homeCareShifts: false });
    const day = await getHomeCareDay.run(adminDb(), sam, {}, NOW);
    expect(day.routines).toEqual([]);
    expect(day.on_shift).toBeNull();
  });

  it('never drops the day asked for behind a long overdue tail, and says when jobs were left out', async () => {
    const late = await data(job(LATE_JOB));
    const batch = adminDb().batch();
    for (let n = 0; n < 200; n++) {
      batch.set(job(`job-old-${String(n)}`), { ...late, dueDate: '2026-10-20' });
    }
    await batch.commit();
    const day = await getHomeCareDay.run(adminDb(), sam, {}, NOW);
    expect(
      day.jobs
        .map((each) => each.id)
        .slice(0, 2)
        .sort(),
    ).toEqual([OVEN_JOB, WINDOWS_JOB].sort());
    expect(day.truncated).toBe(true);
  });

  it('a helper is refused, whatever her grant', async () => {
    await expect(
      getHomeCareDay.run(adminDb(), principalFor(THANDI), {}, NOW),
    ).rejects.toMatchObject({ kind: 'forbidden', reason: 'familyOnly' });
  });
});

describe('list_cleaning_jobs', () => {
  it('lists a window in due order, filters by helper and status, and gives history', async () => {
    const all = await listCleaningJobs.run(adminDb(), sam, { include_history: false }, NOW);
    expect(all.jobs.map((each) => each.id)).toEqual([DONE_JOB, LATE_JOB, OVEN_JOB, WINDOWS_JOB]);
    expect(all).toMatchObject({ from: '2026-10-15', to: '2026-11-28', truncated: false });

    const waiting = await listCleaningJobs.run(
      adminDb(),
      sam,
      { helper_id: THANDI.member, statuses: ['submitted'], include_history: true },
      NOW,
    );
    expect(waiting.jobs.map((each) => each.id)).toEqual([WINDOWS_JOB]);
    expect(waiting.jobs[0]?.handed_in_with_photo).toBe(true);
    expect(waiting.jobs[0]?.history?.map((event) => [event.revision, event.status])).toEqual([
      [0, 'assigned'],
      [1, 'inProgress'],
      [2, 'submitted'],
    ]);
    expect(waiting.jobs[0]?.history?.[0]).toMatchObject({ by: SAM.member, by_name: 'Sam' });

    const none = await listCleaningJobs.run(
      adminDb(),
      sam,
      { helper_id: ZODWA, include_history: false },
      NOW,
    );
    expect(none.jobs).toEqual([]);
  });

  it('a to alone, even one before today, lists the 45 days up to it', async () => {
    const answer = await listCleaningJobs.run(
      adminDb(),
      sam,
      { to: '2026-10-25', include_history: false },
      NOW,
    );
    expect(answer).toMatchObject({ from: '2026-09-11', to: '2026-10-25' });
    expect(answer.jobs.map((each) => each.id)).toEqual([DONE_JOB]);
    const ahead = await listCleaningJobs.run(
      adminDb(),
      sam,
      { from: '2026-10-26', include_history: false },
      NOW,
    );
    expect(ahead).toMatchObject({ from: '2026-10-26', to: '2026-12-09' });
    expect(ahead.jobs.map((each) => each.id)).toEqual([LATE_JOB, OVEN_JOB, WINDOWS_JOB]);
  });

  it('refuses a window backwards or wider than 62 days', async () => {
    for (const window of [
      { from: '2026-10-30', to: '2026-10-29' },
      { from: '2026-10-01', to: '2026-12-31' },
    ]) {
      await expect(
        listCleaningJobs.run(adminDb(), sam, { ...window, include_history: false }, NOW),
      ).rejects.toMatchObject({ kind: 'badRequest', reason: 'badWindow' });
    }
  });
});

describe('create_cleaning_job', () => {
  it('writes the job the app writes, event 0 with it, and its placeholder before photo first', async () => {
    const answer = await createCleaningJob.run(
      adminDb(),
      sam,
      createCleaningJob.input.parse(NEW_JOB),
      NOW,
    );
    const id = answer.job.id;
    const stored = await data(job(id));
    expect(Object.keys(stored).sort()).toEqual([...JOB_CREATE_KEYS].sort());
    expect(stored).toMatchObject({
      title: 'Clean the fridge',
      roomId: KITCHEN,
      helperId: THANDI.member,
      dueDate: '2026-10-30',
      note: 'Use the cloth by the sink',
      productIds: [JIK],
      steps: [
        { id: 's1', text: 'Empty the shelves' },
        { id: 's2', text: 'Wipe inside' },
      ],
      doneStepIds: [],
      beforePhoto: { photoId: 'before', width: PLACEHOLDER_WIDTH, height: PLACEHOLDER_HEIGHT },
      marks: [],
      afterPhoto: null,
      status: 'assigned',
      reviewNote: null,
      revision: 0,
      createdBy: SAM.member,
    });
    expect(stored['createdAt']).toBeInstanceOf(Timestamp);
    expect(stored['updatedAt']).toBeInstanceOf(Timestamp);

    const event = await data(job(id).collection('events').doc('0'));
    expect(Object.keys(event).sort()).toEqual([...JOB_EVENT_KEYS].sort());
    expect(event).toMatchObject({ status: 'assigned', by: SAM.member, note: null });

    expect(objects.saved).toEqual([
      {
        path: `households/${HOUSEHOLD}/homeCareJobs/${id}/before`,
        bytes: PLACEHOLDER_JPEG.length,
        contentType: 'image/jpeg',
        metadata: { uploadedByUid: SAM.uid },
      },
    ]);
    expect(answer.job).toMatchObject({ room: 'Kitchen', helper: 'Thandi', steps_done: 0 });
    expect(objects.deletedObjects).toEqual([]);
    expect(await activity()).toEqual([{ tool: 'create_cleaning_job', kind: 'cleaningJob', id }]);
  });

  it('takes the placeholder away again when the job cannot be saved after it went up', async () => {
    objects.afterSave = async (): Promise<void> => {
      await household().collection('homeCareRooms').doc(KITCHEN).delete();
    };
    await expect(
      createCleaningJob.run(adminDb(), sam, createCleaningJob.input.parse(NEW_JOB), NOW),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'unknownRoom' });
    const [saved] = objects.saved;
    expect(objects.deletedObjects).toEqual([saved?.path]);
    expect((await household().collection('homeCareJobs').get()).size).toBe(4);
    expect(await activity()).toEqual([]);
  });

  it('a placeholder Storage cannot take away leaves the refusal as it was', async () => {
    objects.failDeletes = true;
    objects.afterSave = async (): Promise<void> => {
      await household().collection('homeCareRooms').doc(KITCHEN).delete();
    };
    await expect(
      createCleaningJob.run(adminDb(), sam, createCleaningJob.input.parse(NEW_JOB), NOW),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'unknownRoom' });
    expect(objects.deletedObjects).toEqual([]);
  });

  it('may go to a helper profile nobody has claimed yet', async () => {
    const answer = await createCleaningJob.run(
      adminDb(),
      sam,
      createCleaningJob.input.parse({ ...NEW_JOB, helper_id: ZODWA }),
      NOW,
    );
    expect(answer.job.helper).toBe('Zodwa');
  });

  it('refuses a helper without home-care access, another household’s member, room or a missing product, and writes nothing', async () => {
    const refusals: [Record<string, unknown>, string][] = [
      [{ helper_id: EMMA }, 'notAHelper'],
      [{ helper_id: STRANGER }, 'notAHelper'],
      [{ room_id: ELM_ROOM }, 'unknownRoom'],
      [{ product_ids: ['product-missing'] }, 'unknownProduct'],
    ];
    for (const [change, reason] of refusals) {
      await expect(
        createCleaningJob.run(
          adminDb(),
          sam,
          createCleaningJob.input.parse({ ...NEW_JOB, ...change }),
          NOW,
        ),
        reason,
      ).rejects.toMatchObject({ kind: 'badRequest', reason });
    }
    expect(objects.saved).toEqual([]);
    expect((await household().collection('homeCareJobs').get()).size).toBe(4);
    expect(await activity()).toEqual([]);
  });

  it('refuses the same title for the same helper on the same day until the member confirms', async () => {
    const twin = { ...NEW_JOB, title: '  clean the OVEN ', due_date: '2026-10-29' };
    await expect(
      createCleaningJob.run(adminDb(), sam, createCleaningJob.input.parse(twin), NOW),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'possible_duplicate' });
    expect(objects.saved).toEqual([]);
    const second = await createCleaningJob.run(
      adminDb(),
      sam,
      createCleaningJob.input.parse({ ...twin, confirm_duplicate: true }),
      NOW,
    );
    expect(second.job.title).toBe('clean the OVEN');
  });

  it('refuses a bad day, too many steps and an over-long title before anything is read', () => {
    for (const change of [
      { due_date: '2026-02-30' },
      { steps: Array.from({ length: 31 }, (_, n) => `Step ${String(n)}`) },
      { steps: [] },
      { title: 'x'.repeat(81) },
      { steps: ['x'.repeat(121)] },
      { household_id: 'h-elm' },
    ]) {
      expect(createCleaningJob.input.safeParse({ ...NEW_JOB, ...change }).success).toBe(false);
    }
  });
});

describe('update_cleaning_job', () => {
  it('moves only the keys that change, keeps a kept step’s tick, and leaves what a newer app wrote', async () => {
    await job(OVEN_JOB).update({ futureField: 'kept' });
    const answer = await updateCleaningJob.run(
      adminDb(),
      sam,
      updateCleaningJob.input.parse({
        job_id: OVEN_JOB,
        due_date: '2026-10-31',
        steps: [{ id: 's1', text: 'First step' }, { text: 'Wipe the door' }],
      }),
      NOW,
    );
    expect(answer.changed.sort()).toEqual(['dueDate', 'steps']);
    const stored = await data(job(OVEN_JOB));
    expect(stored).toMatchObject({
      dueDate: '2026-10-31',
      steps: [
        { id: 's1', text: 'First step' },
        { id: 's3', text: 'Wipe the door' },
      ],
      doneStepIds: ['s1'],
      status: 'assigned',
      revision: 0,
      futureField: 'kept',
    });
    expect((stored['updatedAt'] as Timestamp).toMillis()).toBeGreaterThan(
      Timestamp.fromDate(new Date('2026-10-02T00:00:00Z')).toMillis(),
    );
    expect(await activity()).toEqual([
      { tool: 'update_cleaning_job', kind: 'cleaningJob', id: OVEN_JOB },
    ]);
  });

  it('a removed step takes its tick with it; nothing that changes writes nothing', async () => {
    await updateCleaningJob.run(
      adminDb(),
      sam,
      updateCleaningJob.input.parse({
        job_id: OVEN_JOB,
        steps: [{ id: 's2', text: 'Second step' }],
      }),
      NOW,
    );
    expect(await data(job(OVEN_JOB))).toMatchObject({ doneStepIds: [] });
    const same = await updateCleaningJob.run(
      adminDb(),
      sam,
      updateCleaningJob.input.parse({ job_id: OVEN_JOB, title: 'Clean the oven' }),
      NOW,
    );
    expect(same.changed).toEqual([]);
    expect(await activity()).toHaveLength(1);
  });

  it('refuses a handed-in job, a missing one, an unknown step id, a helper without access and an empty change', async () => {
    const cases: [Record<string, unknown>, string, string][] = [
      [{ job_id: WINDOWS_JOB, title: 'x' }, 'conflict', 'jobHandedIn'],
      [{ job_id: DONE_JOB, title: 'x' }, 'conflict', 'jobHandedIn'],
      [{ job_id: 'job-missing', title: 'x' }, 'notFound', 'jobNotFound'],
      [{ job_id: OVEN_JOB, steps: [{ id: 's9', text: 'x' }] }, 'badRequest', 'unknownStepId'],
      [{ job_id: OVEN_JOB, helper_id: EMMA }, 'badRequest', 'notAHelper'],
      [{ job_id: OVEN_JOB, room_id: ELM_ROOM }, 'badRequest', 'unknownRoom'],
      [{ job_id: OVEN_JOB }, 'badRequest', 'nothingToChange'],
    ];
    for (const [args, kind, reason] of cases) {
      await expect(
        updateCleaningJob.run(adminDb(), sam, updateCleaningJob.input.parse(args), NOW),
        reason,
      ).rejects.toMatchObject({ kind, reason });
    }
    expect(await activity()).toEqual([]);
  });
});

describe('review_cleaning_job', () => {
  it('approves a handed-in job: the revision bumped and its event written together', async () => {
    const answer = await reviewCleaningJob.run(
      adminDb(),
      sam,
      { job_id: WINDOWS_JOB, decision: 'approve' },
      NOW,
    );
    expect(answer.job).toMatchObject({ status: 'approved', revision: 3 });
    expect(await data(job(WINDOWS_JOB))).toMatchObject({
      status: 'approved',
      revision: 3,
      reviewNote: null,
    });
    const event = await data(job(WINDOWS_JOB).collection('events').doc('3'));
    expect(Object.keys(event).sort()).toEqual([...JOB_EVENT_KEYS].sort());
    expect(event).toMatchObject({ status: 'approved', by: SAM.member, note: null });
    expect(await activity()).toEqual([
      { tool: 'review_cleaning_job', kind: 'cleaningJob', id: WINDOWS_JOB },
    ]);
  });

  it('sends one back with the note on the job and on its event', async () => {
    await reviewCleaningJob.run(
      adminDb(),
      sam,
      { job_id: WINDOWS_JOB, decision: 'send_back', note: 'The top corners still have streaks' },
      NOW,
    );
    expect(await data(job(WINDOWS_JOB))).toMatchObject({
      status: 'sentBack',
      revision: 3,
      reviewNote: 'The top corners still have streaks',
    });
    expect(await data(job(WINDOWS_JOB).collection('events').doc('3'))).toMatchObject({
      status: 'sentBack',
      note: 'The top corners still have streaks',
    });
  });

  it('refuses a job not handed in, a send-back with no note, a note on approval, and a missing job', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ job_id: OVEN_JOB, decision: 'approve' }, 'notHandedIn'],
      [{ job_id: DONE_JOB, decision: 'send_back', note: 'again' }, 'notHandedIn'],
      [{ job_id: WINDOWS_JOB, decision: 'send_back' }, 'noteNeeded'],
      [{ job_id: WINDOWS_JOB, decision: 'approve', note: 'Great' }, 'noteOnlyWithSendBack'],
      [{ job_id: 'job-missing', decision: 'approve' }, 'jobNotFound'],
    ];
    for (const [args, reason] of cases) {
      await expect(
        reviewCleaningJob.run(adminDb(), sam, reviewCleaningJob.input.parse(args), NOW),
        reason,
      ).rejects.toMatchObject({ reason });
    }
    expect(await data(job(OVEN_JOB))).toMatchObject({ status: 'assigned', revision: 0 });
  });
});

describe('delete_cleaning_job', () => {
  it('removes the job, its history and its photos', async () => {
    await deleteCleaningJob.run(adminDb(), sam, { job_id: WINDOWS_JOB }, NOW);
    expect((await job(WINDOWS_JOB).get()).exists).toBe(false);
    expect((await job(WINDOWS_JOB).collection('events').get()).size).toBe(0);
    expect(objects.deletedPrefixes).toEqual([
      `households/${HOUSEHOLD}/homeCareJobs/${WINDOWS_JOB}/`,
    ]);
    expect(await activity()).toEqual([
      { tool: 'delete_cleaning_job', kind: 'cleaningJob', id: WINDOWS_JOB },
    ]);
  });

  it('a photo Storage cannot remove does not undo the delete', async () => {
    objects.failDeletes = true;
    await expect(deleteCleaningJob.run(adminDb(), sam, { job_id: OVEN_JOB }, NOW)).resolves.toEqual(
      { deleted: OVEN_JOB },
    );
    expect((await job(OVEN_JOB).get()).exists).toBe(false);
  });

  it('refuses a job that is not there, and touches no photo', async () => {
    await expect(
      deleteCleaningJob.run(adminDb(), sam, { job_id: 'job-missing' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'jobNotFound' });
    expect(objects.deletedPrefixes).toEqual([]);
  });
});

describe('room routines', () => {
  const NEW_ROUTINE = {
    name: 'Lounge on Fridays',
    room_id: KITCHEN,
    helper_id: THANDI.member,
    cadence: 'weekly',
    items: [{ text: 'Vacuum' }, { text: 'Dust the shelves' }],
    first_date: '2026-10-30',
  };

  it('lists every routine with whether it falls on the day and what is ticked', async () => {
    const answer = await listCleaningRoutines.run(adminDb(), sam, {}, NOW);
    expect(answer.date).toBe('2026-10-29');
    expect(
      answer.routines.map((routine) => [routine.id, routine.due_on_date, routine.done_count]),
    ).toEqual([
      [BATH_ROUTINE, false, 0],
      [KITCHEN_ROUTINE, true, 1],
    ]);
  });

  it('adds one as the app writes it, starting on its cadence’s rhythm', async () => {
    const answer = await saveCleaningRoutine.run(
      adminDb(),
      sam,
      saveCleaningRoutine.input.parse(NEW_ROUTINE),
      NOW,
    );
    expect(answer.created).toBe(true);
    const stored = await data(household().collection('homeCareRoutines').doc(answer.routine.id));
    expect(Object.keys(stored).sort()).toEqual([...ROUTINE_CREATE_KEYS].sort());
    expect(stored).toMatchObject({
      name: 'Lounge on Fridays',
      cadence: 'weekly',
      items: [
        { id: 'i1', text: 'Vacuum' },
        { id: 'i2', text: 'Dust the shelves' },
      ],
      firstDate: '2026-10-30',
      recurrence: { frequency: 'weekly', interval: 1, weekdays: [5], until: null },
      createdBy: SAM.member,
    });
    expect(await activity()).toEqual([
      { tool: 'save_cleaning_routine', kind: 'cleaningRoutine', id: answer.routine.id },
    ]);
  });

  it("a change answers with today's ticks still on the routine", async () => {
    const answer = await saveCleaningRoutine.run(
      adminDb(),
      sam,
      saveCleaningRoutine.input.parse({ routine_id: KITCHEN_ROUTINE, name: 'Kitchen weekdays' }),
      NOW,
    );
    expect(answer.changed).toEqual(['name']);
    expect(answer.routine.items.map((item) => [item.id, item.done])).toEqual([
      ['i1', false],
      ['i2', true],
      ['i3', false],
    ]);
    expect(answer.routine.done_count).toBe(1);
  });

  it('changes one in the keys that move; a new cadence brings its rhythm', async () => {
    await household().collection('homeCareRoutines').doc(KITCHEN_ROUTINE).update({ extra: 1 });
    const answer = await saveCleaningRoutine.run(
      adminDb(),
      sam,
      saveCleaningRoutine.input.parse({
        routine_id: KITCHEN_ROUTINE,
        cadence: 'deepClean',
        items: [{ id: 'i2', text: 'Sweep the floor' }, { text: 'Mop' }],
      }),
      NOW,
    );
    expect(answer.changed.sort()).toEqual(['cadence', 'items', 'recurrence']);
    expect(
      await data(household().collection('homeCareRoutines').doc(KITCHEN_ROUTINE)),
    ).toMatchObject({
      cadence: 'deepClean',
      items: [
        { id: 'i2', text: 'Sweep the floor' },
        { id: 'i4', text: 'Mop' },
      ],
      recurrence: { frequency: 'monthly', interval: 1, weekdays: [], until: null },
      createdBy: SAM.member,
      extra: 1,
    });
  });

  it('refuses a new routine missing fields, a repeat ending before it starts, a bad helper, room or id', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ name: 'Half a routine' }, 'missingFields'],
      [
        { ...NEW_ROUTINE, recurrence: { frequency: 'daily', until: '2026-10-01' } },
        'untilBeforeDate',
      ],
      [{ ...NEW_ROUTINE, helper_id: STRANGER }, 'notAHelper'],
      [{ ...NEW_ROUTINE, room_id: ELM_ROOM }, 'unknownRoom'],
      [{ routine_id: 'routine-missing', name: 'x' }, 'routineNotFound'],
    ];
    for (const [args, reason] of cases) {
      await expect(
        saveCleaningRoutine.run(adminDb(), sam, saveCleaningRoutine.input.parse(args), NOW),
        reason,
      ).rejects.toMatchObject({ reason });
    }
    expect((await household().collection('homeCareRoutines').get()).size).toBe(2);
  });

  it('deletes one, leaving the days already ticked', async () => {
    await deleteCleaningRoutine.run(adminDb(), sam, { routine_id: KITCHEN_ROUTINE }, NOW);
    expect(
      (await household().collection('homeCareRoutines').doc(KITCHEN_ROUTINE).get()).exists,
    ).toBe(false);
    expect((await household().collection('homeCareRoutineTicks').get()).size).toBe(1);
    await expect(
      deleteCleaningRoutine.run(adminDb(), sam, { routine_id: KITCHEN_ROUTINE }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'routineNotFound' });
  });

  it('ticks a day as the app does: the routine’s helper copied, the caller as who ticked', async () => {
    const answer = await tickCleaningRoutine.run(
      adminDb(),
      sam,
      tickCleaningRoutine.input.parse({
        routine_id: KITCHEN_ROUTINE,
        date: '2026-10-29',
        item_ids: ['i1'],
      }),
      NOW,
    );
    expect(answer.items.map((item) => item.done)).toEqual([true, true, false]);
    const tick = await data(
      household().collection('homeCareRoutineTicks').doc(`${KITCHEN_ROUTINE}_2026-10-29`),
    );
    expect(Object.keys(tick).sort()).toEqual([...ROUTINE_TICK_KEYS].sort());
    expect(tick).toMatchObject({
      routineId: KITCHEN_ROUTINE,
      occurrenceDate: '2026-10-29',
      helperId: THANDI.member,
      doneItemIds: ['i1', 'i2'],
      updatedBy: SAM.member,
    });
    const all = await tickCleaningRoutine.run(
      adminDb(),
      sam,
      tickCleaningRoutine.input.parse({ routine_id: KITCHEN_ROUTINE, date: '2026-10-28' }),
      NOW,
    );
    expect(all.all_done).toBe(true);
    expect(await activity()).toHaveLength(2);
  });

  it('refuses a day the routine does not fall on, a future day, one too far back and an unknown item', async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ routine_id: BATH_ROUTINE, date: '2026-10-29' }, 'notAnOccurrence'],
      [{ routine_id: KITCHEN_ROUTINE, date: '2026-10-30' }, 'dateOutOfReach'],
      [{ routine_id: KITCHEN_ROUTINE, date: '2026-10-21' }, 'dateOutOfReach'],
      [{ routine_id: KITCHEN_ROUTINE, date: '2026-10-29', item_ids: ['i9'] }, 'unknownItem'],
      [{ routine_id: 'routine-missing', date: '2026-10-29' }, 'routineNotFound'],
    ];
    for (const [args, reason] of cases) {
      await expect(
        tickCleaningRoutine.run(adminDb(), sam, tickCleaningRoutine.input.parse(args), NOW),
        reason,
      ).rejects.toMatchObject({ reason });
    }
  });

  it('are refused while routines are switched off in the app', async () => {
    await givenTheFlags({ homeCareRoutines: false });
    await expect(listCleaningRoutines.run(adminDb(), sam, {}, NOW)).rejects.toMatchObject({
      kind: 'forbidden',
      reason: 'notSwitchedOn',
    });
  });
});

describe('products', () => {
  it('lists each product with where it is kept and how much is left', async () => {
    const answer = await listHomeProducts.run(adminDb(), sam, {}, NOW);
    expect(answer.stock_tracking).toBe(true);
    expect(answer.products.map((product) => [product.id, product.stock])).toEqual([
      [SPRAY, 'half'],
      [JIK, 'full'],
    ]);
    expect(answer.products[0]).toMatchObject({
      stock_marked_by: 'Thandi',
      stock_marked_on: '2026-10-27',
    });
    expect(answer.products[1]).toMatchObject({
      where_kept: 'Under the sink',
      keep_from_children: true,
    });
    await givenTheFlags({ homeCareStock: false });
    const off = await listHomeProducts.run(adminDb(), sam, {}, NOW);
    expect(off.products.every((product) => product.stock === null)).toBe(true);
  });

  it('marks stock with only the three stock keys, saying when it will reach the grocery list', async () => {
    const before = await data(household().collection('homeCareProducts').doc(JIK));
    const answer = await setProductStock.run(
      adminDb(),
      sam,
      { product_id: JIK, level: 'low' },
      NOW,
    );
    expect(answer).toMatchObject({ changed: true, goes_on_grocery_list: true });
    const after = await data(household().collection('homeCareProducts').doc(JIK));
    const moved = Object.keys(after).filter(
      (key) => JSON.stringify(after[key]) !== JSON.stringify(before[key]),
    );
    expect(moved.sort()).toEqual([...PRODUCT_STOCK_KEYS].sort());
    expect(after).toMatchObject({ stock: 'low', stockChangedBy: SAM.member });
    expect(after['stockChangedAt']).toBeInstanceOf(Timestamp);

    const again = await setProductStock.run(adminDb(), sam, { product_id: JIK, level: 'out' }, NOW);
    expect(again).toMatchObject({ changed: true, goes_on_grocery_list: false });
    const same = await setProductStock.run(adminDb(), sam, { product_id: JIK, level: 'out' }, NOW);
    expect(same.changed).toBe(false);
    expect(await activity()).toHaveLength(2);
  });

  it('says it will not reach the grocery list when an unbought line of that name is already there', async () => {
    const list = household().collection('groceryItems');
    await list.doc('line-spray').set({
      name: '  blue SPRAY ',
      quantity: null,
      addedBy: SAM.member,
      addedAt: Timestamp.now(),
      boughtAt: null,
      boughtBy: null,
    });
    const answer = await setProductStock.run(
      adminDb(),
      sam,
      { product_id: SPRAY, level: 'low' },
      NOW,
    );
    expect(answer).toMatchObject({ changed: true, goes_on_grocery_list: false });

    await list.doc('line-spray').update({ boughtBy: PAT.member, boughtAt: Timestamp.now() });
    await setProductStock.run(adminDb(), sam, { product_id: SPRAY, level: 'full' }, NOW);
    const bought = await setProductStock.run(
      adminDb(),
      sam,
      { product_id: SPRAY, level: 'out' },
      NOW,
    );
    expect(bought.goes_on_grocery_list).toBe(true);
  });

  it('refuses a missing product, another household’s, and stock while tracking is off', async () => {
    await expect(
      setProductStock.run(adminDb(), sam, { product_id: 'product-missing', level: 'low' }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'productNotFound' });
    await givenTheFlags({ homeCareStock: false });
    await expect(
      setProductStock.run(adminDb(), sam, { product_id: JIK, level: 'low' }, NOW),
    ).rejects.toMatchObject({ kind: 'forbidden', reason: 'notSwitchedOn' });
  });
});

describe('list_helper_shifts', () => {
  it('lists clock-ins newest first as the household’s wall clock', async () => {
    const answer = await listHelperShifts.run(adminDb(), sam, {}, NOW);
    expect(answer.shifts).toEqual([
      {
        id: 'shift-open',
        helper_id: THANDI.member,
        helper: 'Thandi',
        open: true,
        started_date: '2026-10-29',
        started_time: '07:00',
        ended_date: null,
        ended_time: null,
        minutes: null,
      },
      {
        id: 'shift-ended',
        helper_id: THANDI.member,
        helper: 'Thandi',
        open: false,
        started_date: '2026-10-28',
        started_time: '07:00',
        ended_date: '2026-10-28',
        ended_time: '15:30',
        minutes: 510,
      },
    ]);
    const zodwa = await listHelperShifts.run(adminDb(), sam, { helper_id: ZODWA }, NOW);
    expect(zodwa.shifts).toEqual([]);
    const earlier = await listHelperShifts.run(adminDb(), sam, { to: '2026-10-28' }, NOW);
    expect(earlier.shifts.map((shift) => shift.id)).toEqual(['shift-ended']);
  });

  it('refuses a bad window, and while shifts are switched off', async () => {
    await expect(
      listHelperShifts.run(adminDb(), sam, { from: '2026-10-29', to: '2026-10-01' }, NOW),
    ).rejects.toMatchObject({ reason: 'badWindow' });
    await givenTheFlags({ homeCareShifts: false });
    await expect(listHelperShifts.run(adminDb(), sam, {}, NOW)).rejects.toMatchObject({
      reason: 'notSwitchedOn',
    });
  });
});

describe('through the MCP handler', () => {
  it('a read answers with the day as structured content', async () => {
    const call = modern('tools/call', { name: 'get_home_care_day', arguments: {} });
    const reply = await exchange(acceptingOnly('t', sam), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(200);
    const result = rpc(reply).result as { structuredContent: { date: string } };
    expect(result.structuredContent.date).toBe('2026-10-29');
  });

  it('a write without homecare:write is 403 insufficient_scope, and nothing moves', async () => {
    const call = modern('tools/call', {
      name: 'set_product_stock',
      arguments: { product_id: JIK, level: 'low' },
    });
    const reply = await exchange(acceptingOnly('t', readOnly), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    expect(reply.status).toBe(403);
    expect(reply.headers['www-authenticate']).toContain('scope="homecare:write"');
    expect(await data(household().collection('homeCareProducts').doc(JIK))).not.toHaveProperty(
      'stock',
    );
  });

  it('a refusal reaches the model as a tool error it can explain', async () => {
    const call = modern('tools/call', {
      name: 'review_cleaning_job',
      arguments: { job_id: OVEN_JOB, decision: 'approve' },
    });
    const reply = await exchange(acceptingOnly('t', sam), {
      body: call.body,
      headers: { ...call.headers, ...bearer('t') },
    });
    const result = rpc(reply).result as { isError: boolean; content: { text: string }[] };
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toMatch(/only a job the helper has handed in/);
  });
});
