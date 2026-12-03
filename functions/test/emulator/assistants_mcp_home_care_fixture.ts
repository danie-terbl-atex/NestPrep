import { FieldPath, Timestamp, type DocumentReference } from 'firebase-admin/firestore';

import type { ObjectStore, StoredObject } from '../../src/shared/storage';
import {
  EMMA,
  HOUSEHOLD,
  NOMSA,
  OTHER_HOUSEHOLD,
  PAT,
  SAM,
  THANDI,
  givenTheOakStreetNest,
} from './assistants_mcp_fixture';
import { adminDb } from './emulator_harness';

/**
 * The Oak Street Nest's home care and nanny hub, as the app leaves them
 * (assistants ADR-0007; home-care ADR-0001 to ADR-0007, nanny-hub ADR-0001 to
 * ADR-0006), on the shared fixture's people: Thandi, the claimed helper, sees
 * her own home-care work; Zodwa is a helper profile nobody has claimed; and
 * the nanny hub holds, beside what an assistant may read, the things it must
 * never answer with — contacts, the home sheet, a shift's entries, a pickup
 * person's details, a summary's moments — each carrying a marker word a test
 * looks for. The clock is the shared fixture's: Thursday 29 October 2026,
 * 10:00 in Johannesburg.
 */

export const ZODWA = 'm-zodwa';
export const KITCHEN = 'room-kitchen';
export const BATHROOM = 'room-bathroom';
export const ELM_ROOM = 'room-elm';
export const JIK = 'product-jik';
export const SPRAY = 'product-spray';

/** Assigned, due today, its first step ticked. */
export const OVEN_JOB = 'job-oven';
/** Handed in at revision 2, waiting for review. */
export const WINDOWS_JOB = 'job-windows';
/** Still with the helper three days after it was due. */
export const LATE_JOB = 'job-late';
/** Approved last week. */
export const DONE_JOB = 'job-done';
export const KITCHEN_ROUTINE = 'routine-kitchen';
export const BATH_ROUTINE = 'routine-bath';

export const OPEN_SHIFT = 'nanny-shift-open';
export const ENDED_SHIFT = 'nanny-shift-ended';
export const GOGO = 'pickup-gogo';

/** Words that live only in what an assistant must never read. */
export const NEVER_READ = [
  'SECRET-PHONE',
  'SECRET-IDNOTE',
  'SECRET-INCIDENT',
  'SECRET-MOMENT',
  'SECRET-CLOSING',
  'SECRET-ADDRESS',
  'SECRET-MEDICAL',
  'SECRET-CONTACT',
  'secretphoto1',
] as const;

const household = (id = HOUSEHOLD): DocumentReference => adminDb().collection('households').doc(id);
const at = (iso: string): Timestamp => Timestamp.fromDate(new Date(iso));
const CREATED = at('2026-10-01T08:00:00Z');

export async function givenTheFlags(flags: Record<string, boolean>): Promise<void> {
  await adminDb().collection('appConfig').doc('flags').set(flags, { merge: true });
}

export async function givenOakStreetHomeCare(): Promise<void> {
  await givenTheOakStreetNest();
  const home = household();
  await givenTheFlags({
    homeCareRoutines: true,
    homeCareStock: true,
    homeCareShifts: true,
    homeCareHelperLanguage: true,
    nannyPickups: true,
    nannyShiftOnly: true,
  });
  await home.update(new FieldPath('access', THANDI.uid, 'homeCare'), 'own');
  await home.collection('members').doc(ZODWA).set({
    displayName: 'Zodwa Khumalo',
    color: 'green',
    role: 'helper',
    claimedBy: null,
  });

  for (const [id, name, kind] of [
    [KITCHEN, 'Kitchen', 'kitchen'],
    [BATHROOM, 'Main bathroom', 'bathroom'],
  ] as const) {
    await home
      .collection('homeCareRooms')
      .doc(id)
      .set({ name, kind, createdBy: SAM.member, createdAt: CREATED });
  }
  await household(OTHER_HOUSEHOLD)
    .collection('homeCareRooms')
    .doc(ELM_ROOM)
    .set({ name: 'Elm kitchen', kind: 'kitchen', createdBy: 'm-stranger', createdAt: CREATED });

  await home.collection('homeCareProducts').doc(JIK).set({
    name: 'Jik',
    kind: 'bleach',
    whereKept: 'Under the sink',
    note: null,
    keepFromChildren: true,
    keepFromPets: true,
    createdBy: SAM.member,
    createdAt: CREATED,
  });
  await home
    .collection('homeCareProducts')
    .doc(SPRAY)
    .set({
      name: 'Blue spray',
      kind: 'allPurpose',
      whereKept: null,
      note: null,
      keepFromChildren: false,
      keepFromPets: false,
      createdBy: SAM.member,
      createdAt: CREATED,
      stock: 'half',
      stockChangedBy: THANDI.member,
      stockChangedAt: at('2026-10-27T09:00:00Z'),
    });

  await givenJob(OVEN_JOB, {
    title: 'Clean the oven',
    roomId: KITCHEN,
    dueDate: '2026-10-29',
    status: 'assigned',
    revision: 0,
    doneStepIds: ['s1'],
    productIds: [JIK],
  });
  await givenJob(WINDOWS_JOB, {
    title: 'Wash the windows',
    roomId: BATHROOM,
    dueDate: '2026-10-29',
    status: 'submitted',
    revision: 2,
    doneStepIds: ['s1', 's2'],
    afterPhoto: { photoId: 'after-2', width: 600, height: 800 },
  });
  await givenJob(LATE_JOB, {
    title: 'Defrost the freezer',
    roomId: KITCHEN,
    dueDate: '2026-10-26',
    status: 'inProgress',
    revision: 1,
    doneStepIds: [],
  });
  await givenJob(DONE_JOB, {
    title: 'Scrub the bath',
    roomId: BATHROOM,
    dueDate: '2026-10-22',
    status: 'approved',
    revision: 2,
    doneStepIds: ['s1', 's2'],
  });

  await home
    .collection('homeCareRoutines')
    .doc(KITCHEN_ROUTINE)
    .set({
      name: 'Kitchen every day',
      roomId: KITCHEN,
      cadence: 'daily',
      items: [
        { id: 'i1', text: 'Wipe the counters' },
        { id: 'i2', text: 'Sweep the floor' },
        { id: 'i3', text: 'Empty the bin' },
      ],
      helperId: THANDI.member,
      firstDate: '2026-10-01',
      recurrence: { frequency: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5], until: null },
      createdBy: SAM.member,
      createdAt: CREATED,
    });
  await home
    .collection('homeCareRoutines')
    .doc(BATH_ROUTINE)
    .set({
      name: 'Bathroom on Mondays',
      roomId: BATHROOM,
      cadence: 'weekly',
      items: [{ id: 'i1', text: 'Clean the mirror' }],
      helperId: THANDI.member,
      firstDate: '2026-10-05',
      recurrence: { frequency: 'weekly', interval: 1, weekdays: [1], until: null },
      createdBy: SAM.member,
      createdAt: CREATED,
    });
  await home
    .collection('homeCareRoutineTicks')
    .doc(`${KITCHEN_ROUTINE}_2026-10-29`)
    .set({
      routineId: KITCHEN_ROUTINE,
      occurrenceDate: '2026-10-29',
      helperId: THANDI.member,
      doneItemIds: ['i2'],
      updatedBy: THANDI.member,
      updatedAt: at('2026-10-29T06:30:00Z'),
    });

  await home
    .collection('homeCareShifts')
    .doc('shift-open')
    .set({
      helperId: THANDI.member,
      status: 'open',
      startedAt: at('2026-10-29T05:00:00Z'),
      startedBy: THANDI.member,
      startedVia: 'app',
      endedAt: null,
      endedBy: null,
      endedVia: null,
    });
  await home
    .collection('homeCareShifts')
    .doc('shift-ended')
    .set({
      helperId: THANDI.member,
      status: 'ended',
      startedAt: at('2026-10-28T05:00:00Z'),
      startedBy: THANDI.member,
      startedVia: 'app',
      endedAt: at('2026-10-28T13:30:00Z'),
      endedBy: THANDI.member,
      endedVia: 'frame',
    });
}

async function givenJob(
  id: string,
  job: {
    title: string;
    roomId: string;
    dueDate: string;
    status: string;
    revision: number;
    doneStepIds: string[];
    productIds?: string[];
    afterPhoto?: Record<string, unknown>;
  },
): Promise<void> {
  const ref = household().collection('homeCareJobs').doc(id);
  await ref.set({
    title: job.title,
    roomId: job.roomId,
    helperId: THANDI.member,
    dueDate: job.dueDate,
    note: null,
    productIds: job.productIds ?? [],
    steps: [
      { id: 's1', text: 'First step' },
      { id: 's2', text: 'Second step' },
    ],
    doneStepIds: job.doneStepIds,
    beforePhoto: { photoId: 'before', width: 1200, height: 900 },
    marks: [{ points: [0.1, 0.1, 0.2, 0.2] }],
    afterPhoto: job.afterPhoto ?? null,
    status: job.status,
    reviewNote: null,
    revision: job.revision,
    createdBy: SAM.member,
    createdAt: CREATED,
    updatedAt: CREATED,
  });
  const history = ['assigned', 'inProgress', 'submitted', 'approved'].slice(0, job.revision + 1);
  for (const [revision, status] of history.entries()) {
    await ref
      .collection('events')
      .doc(String(revision))
      .set({
        status: revision === job.revision ? job.status : status,
        by: revision === 0 ? SAM.member : THANDI.member,
        note: null,
        at: at(`2026-10-2${String(revision + 1)}T08:00:00Z`),
      });
  }
}

export async function givenOakStreetNannyHub(): Promise<void> {
  const home = household();
  await home
    .collection('nannyChildCards')
    .doc(EMMA)
    .set({
      routines: [
        { label: 'Nap', minuteOfDay: 780, note: 'With the lights off' },
        { label: 'Bath', minuteOfDay: null, note: null },
      ],
      comfortItems: ['Blue bunny'],
      settling: 'Sing to her',
      goodToKnow: null,
      photoId: 'secretphoto1',
      updatedBy: SAM.member,
      updatedAt: CREATED,
    });
  await home.collection('nannyGuide').doc('spot-nappies').set({
    title: 'Nappies',
    note: 'Top shelf',
    photoId: 'secretphoto1',
    createdBy: SAM.member,
    createdAt: CREATED,
  });
  await home
    .collection('nannyRules')
    .doc('rule-screens')
    .set({ text: 'No screens after six', createdBy: SAM.member, createdAt: CREATED });
  await home
    .collection('nannyChecklists')
    .doc('arrival')
    .set({
      items: [
        { id: 'a1', text: 'Wash hands' },
        { id: 'a2', text: 'Check the bag' },
      ],
      updatedBy: SAM.member,
      updatedAt: CREATED,
    });
  await home
    .collection('nannyChecklists')
    .doc('bedtime')
    .set({
      items: [{ id: 'b1', text: 'Brush teeth' }],
      updatedBy: SAM.member,
      updatedAt: CREATED,
    });
  await home.collection('nannyContacts').doc('contact-1').set({
    name: 'SECRET-CONTACT',
    kind: 'doctor',
    phone: '+27 11 000 0000',
    note: null,
    createdBy: SAM.member,
    createdAt: CREATED,
  });
  await home.collection('nannyHome').doc('sheet').set({
    address: 'SECRET-ADDRESS',
    medicalAidScheme: 'SECRET-MEDICAL',
    medicalAidPlan: null,
    medicalAidNumber: null,
    updatedBy: SAM.member,
    updatedAt: CREATED,
  });

  const open = home.collection('nannyShifts').doc(OPEN_SHIFT);
  await open.set({
    carerMemberId: NOMSA.member,
    startedBy: SAM.member,
    startedAt: at('2026-10-29T06:15:00Z'),
    endedAt: null,
    endedBy: null,
    status: 'open',
    ticks: { 'arrival:a1': true, 'arrival:gone': true },
  });
  await open
    .collection('entries')
    .doc('entry-1')
    .set({
      kind: 'incident',
      note: 'SECRET-INCIDENT',
      mood: null,
      childIds: [EMMA],
      photoId: null,
      at: at('2026-10-29T07:00:00Z'),
      byMemberId: NOMSA.member,
      createdAt: at('2026-10-29T07:00:00Z'),
    });
  await home
    .collection('nannyShifts')
    .doc(ENDED_SHIFT)
    .set({
      carerMemberId: NOMSA.member,
      startedBy: SAM.member,
      startedAt: at('2026-10-27T06:00:00Z'),
      endedAt: at('2026-10-27T15:00:00Z'),
      endedBy: NOMSA.member,
      status: 'ended',
      ticks: { 'arrival:a1': true, 'arrival:a2': true, 'bedtime:b1': true },
    });
  await home
    .collection('nannyShiftSummaries')
    .doc(ENDED_SHIFT)
    .set({
      carerMemberId: NOMSA.member,
      startedAt: at('2026-10-27T06:00:00Z'),
      endedAt: at('2026-10-27T15:00:00Z'),
      endedBy: NOMSA.member,
      counts: { meal: 2, incident: 1 },
      moments: [{ kind: 'incident', note: 'SECRET-MOMENT' }],
      isTrimmed: false,
      entryCount: 3,
      photoCount: 0,
      childIds: [EMMA],
      checklist: { ticked: 3, total: 3 },
      closingNote: 'SECRET-CLOSING',
    });

  await home
    .collection('nannyPickupPeople')
    .doc(GOGO)
    .set({
      name: 'Gogo Dlamini',
      relationship: 'Granny',
      idNote: 'SECRET-IDNOTE',
      phone: 'SECRET-PHONE',
      photoId: 'secretphoto1',
      childIds: [EMMA],
      createdBy: SAM.member,
      createdAt: CREATED,
    });
  await home.collection('nannySchoolRuns').doc(`${EMMA}_4`).set({
    childId: EMMA,
    weekday: 4,
    personId: null,
    memberId: PAT.member,
    atMinute: 900,
    place: 'School gate',
    updatedBy: SAM.member,
    updatedAt: CREATED,
  });
  await home.collection('nannyPickupChanges').doc(`${EMMA}_2026-10-29`).set({
    childId: EMMA,
    date: '2026-10-29',
    personId: GOGO,
    memberId: null,
    atMinute: 960,
    note: 'Gogo today',
    updatedBy: SAM.member,
    updatedAt: CREATED,
  });
  await home
    .collection('nannyBookings')
    .doc('booking-1')
    .set({
      carerMemberId: NOMSA.member,
      startsAt: at('2026-10-30T05:00:00Z'),
      endsAt: at('2026-10-30T15:00:00Z'),
      note: 'Half day at school',
      createdBy: SAM.member,
      createdAt: CREATED,
    });
  await home
    .collection('nannyBookings')
    .doc('booking-old')
    .set({
      carerMemberId: NOMSA.member,
      startsAt: at('2026-09-01T05:00:00Z'),
      endsAt: at('2026-09-01T15:00:00Z'),
      note: null,
      createdBy: SAM.member,
      createdAt: CREATED,
    });
}

/** Storage as a tool sees it, recording what it was asked to do. */
export class RecordingObjects implements ObjectStore {
  readonly saved: {
    path: string;
    bytes: number;
    contentType: string;
    metadata: Readonly<Record<string, string>> | undefined;
  }[] = [];
  readonly deletedPrefixes: string[] = [];
  readonly deletedObjects: string[] = [];
  failDeletes = false;
  /** Runs once a save is recorded, as something else changing meanwhile. */
  afterSave: (() => Promise<void>) | null = null;

  deletePrefix(prefix: string): Promise<void> {
    if (this.failDeletes) return Promise.reject(new Error('storage down'));
    this.deletedPrefixes.push(prefix);
    return Promise.resolve();
  }

  save(
    path: string,
    contents: string | Uint8Array,
    contentType: string,
    _cacheControl?: string,
    customMetadata?: Readonly<Record<string, string>>,
  ): Promise<void> {
    this.saved.push({ path, bytes: contents.length, contentType, metadata: customMetadata });
    return this.afterSave === null ? Promise.resolve() : this.afterSave();
  }

  read(): Promise<Buffer | null> {
    return Promise.resolve(null);
  }

  listCreatedBefore(): Promise<string[]> {
    return Promise.resolve([]);
  }

  deleteObjects(paths: readonly string[]): Promise<void> {
    if (this.failDeletes) return Promise.reject(new Error('storage down'));
    this.deletedObjects.push(...paths);
    return Promise.resolve();
  }

  list(): Promise<StoredObject[]> {
    return Promise.resolve([]);
  }

  exists(): Promise<boolean> {
    return Promise.resolve(false);
  }
}
