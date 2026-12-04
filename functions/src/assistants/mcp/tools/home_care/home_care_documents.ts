import {
  Timestamp,
  type CollectionReference,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import { z } from 'zod';

import { storedRecurrence } from '../../../../chore_points/occurrence_check';
import { HOME_CARE_JOBS, HOME_CARE_SHIFTS, JOB_EVENTS } from '../../../../frames/frame_jobs';
import { HOME_CARE_PRODUCTS } from '../../../../home_care/home_care_refs';
import { STOCK_LEVELS } from '../../../../home_care/restock_decision';
import { householdRef } from '../../../../household/documents';

/**
 * Home care's documents as the app writes and reads them (home-care ADR-0001
 * to ADR-0007; assistants ADR-0007): the key lists the tools write, held to
 * the Dart `toJson` and the rules by `home_care_contract.test.ts`, the limits
 * the rules and the app keep, and each stored document read defensively.
 */

export { HOME_CARE_JOBS, HOME_CARE_SHIFTS, JOB_EVENTS, HOME_CARE_PRODUCTS };
export const HOME_CARE_ROOMS = 'homeCareRooms';
export const HOME_CARE_ROUTINES = 'homeCareRoutines';
export const HOME_CARE_ROUTINE_TICKS = 'homeCareRoutineTicks';

export const JOB_TITLE_LIMIT = 80;
export const JOB_NOTE_LIMIT = 500;
export const REVIEW_NOTE_LIMIT = 500;
export const JOB_STEP_LIMIT = 30;
export const JOB_PRODUCT_LIMIT = 20;
/** The app's step and routine-item field; the rules bound only how many there are. */
export const STEP_TEXT_LIMIT = 120;
export const ROUTINE_NAME_LIMIT = 60;
export const ROUTINE_ITEM_LIMIT = 30;
export const ROOM_NAME_LIMIT = 60;
/** The app's `HomeCareLibraryRepository.roomLimit`: it shows no more rooms than these. */
export const ROOM_LIMIT = 60;

/** The app's own read bounds (`CleaningJobRepository.jobLimit`, `eventLimit`). */
export const JOB_READ_LIMIT = 200;
export const JOB_EVENT_LIMIT = 100;
export const ROUTINE_READ_LIMIT = 100;
export const PRODUCT_READ_LIMIT = 100;
export const ROOM_READ_LIMIT = 100;
export const SHIFT_READ_LIMIT = 200;

export const JOB_STATUSES = [
  'assigned',
  'inProgress',
  'submitted',
  'approved',
  'sentBack',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Still with the helper: the only statuses family may edit the details in. */
export const WITH_HELPER: readonly JobStatus[] = ['assigned', 'inProgress', 'sentBack'];

export const ROUTINE_CADENCES = ['daily', 'weekly', 'deepClean'] as const;
export type RoutineCadence = (typeof ROUTINE_CADENCES)[number];

/** The before photo's name in Storage and on the job (home-care ADR-0003). */
export const BEFORE_PHOTO_ID = 'before';

/** Every key a new job carries — `CleaningJob.toJson` and the rules' create list. */
export const JOB_CREATE_KEYS = [
  'title',
  'roomId',
  'helperId',
  'dueDate',
  'note',
  'productIds',
  'steps',
  'doneStepIds',
  'beforePhoto',
  'marks',
  'afterPhoto',
  'status',
  'reviewNote',
  'revision',
  'createdBy',
  'createdAt',
  'updatedAt',
] as const;

/** What a details edit may move, beside `updatedAt` — the rules' `homeCareIsDetailsEdit`. */
export const JOB_DETAIL_KEYS = [
  'title',
  'roomId',
  'helperId',
  'dueDate',
  'note',
  'productIds',
  'steps',
  'doneStepIds',
] as const;

export const JOB_APPROVE_KEYS = ['status', 'revision', 'updatedAt'] as const;
export const JOB_SEND_BACK_KEYS = ['status', 'revision', 'reviewNote', 'updatedAt'] as const;
export const JOB_EVENT_KEYS = ['status', 'by', 'note', 'at'] as const;

export const ROUTINE_CREATE_KEYS = [
  'name',
  'roomId',
  'cadence',
  'items',
  'helperId',
  'firstDate',
  'recurrence',
  'createdBy',
  'createdAt',
] as const;

export const ROUTINE_EDITABLE_KEYS = [
  'name',
  'roomId',
  'cadence',
  'items',
  'helperId',
  'firstDate',
  'recurrence',
] as const;

export const ROUTINE_TICK_KEYS = [
  'routineId',
  'occurrenceDate',
  'helperId',
  'doneItemIds',
  'updatedBy',
  'updatedAt',
] as const;

export const ROOM_KINDS = [
  'kitchen',
  'lounge',
  'dining',
  'bedroom',
  'kidsRoom',
  'bathroom',
  'laundry',
  'office',
  'outside',
  'garage',
  'other',
] as const;

/** Every key a new room carries — `HomeCareRoom.toJson` and the rules' create list. */
export const ROOM_CREATE_KEYS = ['name', 'kind', 'createdBy', 'createdAt'] as const;

/** What a room edit may move — the rules' update list. */
export const ROOM_EDITABLE_KEYS = ['name', 'kind'] as const;

export const PRODUCT_STOCK_KEYS = ['stock', 'stockChangedBy', 'stockChangedAt'] as const;

export function homeCareOf(
  store: Firestore,
  householdId: string,
  collection: string,
): CollectionReference {
  return householdRef(store, householdId).collection(collection);
}

export function jobsOf(store: Firestore, householdId: string): CollectionReference {
  return homeCareOf(store, householdId, HOME_CARE_JOBS);
}

export function jobEventRef(job: DocumentReference, revision: number): DocumentReference {
  return job.collection(JOB_EVENTS).doc(String(revision));
}

export function routineTickId(routineId: string, date: string): string {
  return `${routineId}_${date}`;
}

const itemShape = z.object({ id: z.string(), text: z.string().catch('') });
const itemsShape = z
  .array(z.unknown())
  .catch([])
  .transform((items) =>
    items.flatMap((item) => {
      const parsed = itemShape.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }),
  );

export const storedJob = z.object({
  title: z.string(),
  roomId: z.string(),
  helperId: z.string(),
  dueDate: z.string(),
  note: z.string().nullable().catch(null).default(null),
  productIds: z.array(z.string()).catch([]).default([]),
  steps: itemsShape.default([]),
  doneStepIds: z.array(z.string()).catch([]).default([]),
  afterPhoto: z.unknown().optional(),
  status: z.enum(JOB_STATUSES).catch('assigned').default('assigned'),
  reviewNote: z.string().nullable().catch(null).default(null),
  revision: z.number().int().nonnegative().catch(0).default(0),
  createdBy: z.string().catch(''),
});
export type StoredJob = z.infer<typeof storedJob>;

export const storedJobEvent = z.object({
  status: z.enum(JOB_STATUSES),
  by: z.string().catch(''),
  note: z.string().nullable().catch(null).default(null),
  at: z.instanceof(Timestamp).nullable().catch(null).default(null),
});

export const storedRoutine = z.object({
  name: z.string(),
  roomId: z.string(),
  cadence: z.enum(ROUTINE_CADENCES).catch('daily'),
  items: itemsShape.default([]),
  helperId: z.string(),
  firstDate: z.string(),
  recurrence: storedRecurrence.nullable().catch(null).default(null),
});
export type StoredRoutine = z.infer<typeof storedRoutine>;

export const storedTick = z.object({ doneItemIds: z.array(z.string()).catch([]) });

export const storedRoom = z.object({ name: z.string(), kind: z.string().catch('other') });

export const storedProduct = z.object({
  name: z.string(),
  kind: z.string().catch('other'),
  whereKept: z.string().nullable().catch(null).default(null),
  note: z.string().nullable().catch(null).default(null),
  keepFromChildren: z.boolean().catch(false).default(false),
  keepFromPets: z.boolean().catch(false).default(false),
  stock: z.enum(STOCK_LEVELS).catch('full').default('full'),
  stockChangedBy: z.string().nullable().catch(null).default(null),
  stockChangedAt: z.instanceof(Timestamp).nullable().catch(null).default(null),
});
export type StoredProduct = z.infer<typeof storedProduct>;

export const storedShift = z.object({
  helperId: z.string(),
  status: z.string().catch('ended'),
  startedAt: z.instanceof(Timestamp),
  endedAt: z.instanceof(Timestamp).nullable().catch(null).default(null),
});
