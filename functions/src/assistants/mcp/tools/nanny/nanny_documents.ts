import { Timestamp, type CollectionReference, type Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';

import { householdRef } from '../../../../household/documents';
import { CHECKLISTS, MOMENTS, SHIFTS, SUMMARIES } from '../../../../nanny_hub/nanny_refs';
import { NANNY_BOOKINGS } from '../../../../household/shift_window';

/**
 * The nanny hub's documents an assistant may touch (assistants ADR-0007;
 * nanny-hub ADR-0001 to ADR-0006), and nothing else: an allow-list, so the
 * contacts, the home sheet (address, medical aid), a shift's entries
 * (incidents, medicine), photo updates, pickup people's details, passes and
 * house codes have no name here and so no read. Each document is parsed into
 * only the fields a tool may answer with; the rest is never held.
 */

export { MOMENTS };
export type Moment = (typeof MOMENTS)[number];

export const CHILD_CARDS = 'nannyChildCards';
export const GUIDE = 'nannyGuide';
export const HOUSE_RULES = 'nannyRules';
export const SCHOOL_RUNS = 'nannySchoolRuns';
export const PICKUP_CHANGES = 'nannyPickupChanges';
/** Read for a person's first name only. */
export const PICKUP_PEOPLE = 'nannyPickupPeople';
export { CHECKLISTS, SHIFTS, SUMMARIES, NANNY_BOOKINGS };

/** `NannyLimits`: items per checklist, and the app's field for one. */
export const CHECKLIST_ITEM_LIMIT = 20;
export const CHECKLIST_TEXT_LIMIT = 80;

/** The app's own listen bounds (`NannyLimits.cardListen` …), and as many bookings as a month holds. */
export const CARD_READ_LIMIT = 20;
export const GUIDE_READ_LIMIT = 40;
export const RULE_READ_LIMIT = 30;
export const RUN_READ_LIMIT = 100;
export const CHANGE_READ_LIMIT = 200;
export const BOOKING_READ_LIMIT = 200;
export const OPEN_SHIFT_LIMIT = 5;

/** The keys `ShiftChecklist.toJson` writes and the rules' create list. */
export const CHECKLIST_KEYS = ['items', 'updatedBy', 'updatedAt'] as const;

export function hubOf(
  store: Firestore,
  householdId: string,
  collection: string,
): CollectionReference {
  return householdRef(store, householdId).collection(collection);
}

const itemShape = z.object({ id: z.string(), text: z.string() });

/** Items that parse, in order; one that does not is left off rather than trusted. */
const items = z
  .array(z.unknown())
  .catch([])
  .transform((list) =>
    list.flatMap((item) => {
      const parsed = itemShape.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }),
  );

export const storedChecklist = z.object({ items: items.default([]) });

const routineShape = z.object({
  label: z.string(),
  minuteOfDay: z.number().int().min(0).max(1439).nullable().catch(null).default(null),
  note: z.string().nullable().catch(null).default(null),
});

/** A child card without its photo. */
export const storedChildCard = z.object({
  routines: z
    .array(z.unknown())
    .catch([])
    .default([])
    .transform((list) =>
      list.flatMap((routine) => {
        const parsed = routineShape.safeParse(routine);
        return parsed.success ? [parsed.data] : [];
      }),
    ),
  comfortItems: z.array(z.string()).catch([]).default([]),
  settling: z.string().nullable().catch(null).default(null),
  goodToKnow: z.string().nullable().catch(null).default(null),
});

/** A place in the house guide without its photo. */
export const storedGuideSpot = z.object({
  title: z.string(),
  note: z.string().nullable().catch(null).default(null),
});

export const storedHouseRule = z.object({ text: z.string() });

/** A shift with its checklist ticks; its entries are a subcollection never read. */
export const storedShift = z.object({
  carerMemberId: z.string(),
  status: z.string().catch('open'),
  startedAt: z.instanceof(Timestamp).nullable().catch(null).default(null),
  endedAt: z.instanceof(Timestamp).nullable().catch(null).default(null),
  ticks: z.record(z.string(), z.unknown()).catch({}).default({}),
});

/** A shift's summary: its counts and checklist progress, never its moments or closing note. */
export const storedSummary = z.object({
  counts: z.record(z.string(), z.number().int()).catch({}).default({}),
  entryCount: z.number().int().catch(0).default(0),
  checklist: z
    .object({ ticked: z.number().int(), total: z.number().int() })
    .nullable()
    .catch(null)
    .default(null),
});

export const storedSchoolRun = z.object({
  childId: z.string(),
  weekday: z.number().int().min(1).max(7),
  personId: z.string().nullable().catch(null).default(null),
  memberId: z.string().nullable().catch(null).default(null),
  atMinute: z.number().int().min(0).max(1439).nullable().catch(null).default(null),
  place: z.string().nullable().catch(null).default(null),
});
export type StoredSchoolRun = z.infer<typeof storedSchoolRun>;

export const storedPickupChange = z.object({
  childId: z.string(),
  date: z.string(),
  personId: z.string().nullable().catch(null).default(null),
  memberId: z.string().nullable().catch(null).default(null),
  atMinute: z.number().int().min(0).max(1439).nullable().catch(null).default(null),
  note: z.string().nullable().catch(null).default(null),
});
export type StoredPickupChange = z.infer<typeof storedPickupChange>;

/** A pickup person read for the one field an assistant may see. */
export const storedPickupName = z.object({ name: z.string() });

export const storedBooking = z.object({
  carerMemberId: z.string(),
  startsAt: z.instanceof(Timestamp),
  endsAt: z.instanceof(Timestamp),
  note: z.string().nullable().catch(null).default(null),
});

/** Ticks on a shift are `moment:itemId` → true (`ShiftChecklist.tickKey`). */
export function tickKey(moment: string, itemId: string): string {
  return `${moment}:${itemId}`;
}
