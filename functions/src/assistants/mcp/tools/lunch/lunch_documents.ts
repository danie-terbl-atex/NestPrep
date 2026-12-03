import type {
  CollectionReference,
  DocumentReference,
  DocumentSnapshot,
  Firestore,
} from 'firebase-admin/firestore';
import { z } from 'zod';

import { FAMILY_PROFILES } from '../../../../family_profiles/member_details';
import { HOUSEHOLDS, MEMBERS } from '../../../../household/documents';
import { isAllergen, type ChildFoodRules } from '../../../../plan_week/food_safety';
import { mondayOf, mondayOfWeek, weekKeyOf } from '../../../../plan_week/iso_week';
import {
  LUNCH_PLANS,
  LUNCH_SLOTS,
  SCHOOLS,
  storedProfile,
  storedSchool,
} from '../../../../plan_week/week_documents';
import { childFoodRules } from '../../../../plan_week/week_reads';
import { addDays, parseDay } from '../../../../school_letter/plain_date';
import { AssistantRefusal } from '../../../principal';
import { documentId } from '../../validators';

/**
 * The lunch box as the app writes and reads it (lunch-box ADR-0001, ADR-0003,
 * ADR-0006; assistants ADR-0007): the library, one plan per child and ISO
 * week, go-to boxes, the pantry and packed days, with the keys the Dart
 * models' `toJson` writes and the rules partials accept.
 */
export const LUNCH_ITEMS = 'lunchItems';
export const LUNCH_FAVOURITES = 'lunchFavourites';
export const LUNCH_PANTRY = 'lunchPantry';
export const LUNCH_PACKED = 'lunchPacked';
export { LUNCH_PLANS, LUNCH_SLOTS };

/** The app's own read bounds (`LunchRepository.itemLimit`, `favouriteLimit`). */
export const LUNCH_ITEM_LIMIT = 400;
export const LUNCH_FAVOURITE_LIMIT = 200;

/** The keys a plan write names, as the app's `_writePlan` names them. */
export const LUNCH_PLAN_WRITTEN_KEYS = ['childId', 'week', 'weekStart', 'slots'] as const;

/** What one compartment holds: `LunchPick.toJson`. */
export const LUNCH_PICK_KEYS = ['itemId', 'name', 'allergens'] as const;

/** `LunchPackedDay.toJson`. */
export const LUNCH_PACKED_KEYS = ['childId', 'date', 'week', 'itemIds', 'by', 'at'] as const;

/** What packing moves on a pantry entry, as the app's `_move` does. */
export const LUNCH_PANTRY_MOVED_KEYS = ['portions', 'updatedBy', 'updatedAt'] as const;

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;

export const lunchSlot = z.enum(LUNCH_SLOTS);
export type LunchSlotName = z.infer<typeof lunchSlot>;

export const schoolDay = z
  .number()
  .int()
  .min(1)
  .max(5)
  .describe('School day of the week: Monday 1 to Friday 5.');

export const childIdInput = documentId.describe(
  "The child's member id, from get_household (a member marked child).",
);

export const weekInput = z
  .string()
  .regex(/^(\d{4}-W\d{2}|\d{4}-\d{2}-\d{2})$/, 'an ISO week as YYYY-Www, or a day as YYYY-MM-DD')
  .describe(
    'The school week: an ISO week as YYYY-Www ("2026-W49"), or any day in it as YYYY-MM-DD. Leave out for this week.',
  );

export const storedLunchItem = z.object({
  name: z.string().min(1),
  slot: z.string(),
  allergens: z.unknown().optional(),
  prepAhead: z.boolean().catch(false),
  archived: z.boolean().catch(false),
});
export type StoredLunchItem = z.infer<typeof storedLunchItem>;

export const storedPick = z.object({
  itemId: z.string().min(1),
  name: z.string(),
  allergens: z.unknown().optional(),
});
export type StoredPick = z.infer<typeof storedPick>;

export const storedFavourite = z.object({
  childId: z.string(),
  name: z.string(),
  picks: z.record(z.string(), z.unknown()).catch({}),
});

const storedVerdict = z.enum(['ate', 'left']);

export const storedFeedback = z.object({
  verdict: storedVerdict,
  items: z.record(z.string(), z.unknown()).catch({}),
});

export const storedPlan = z.object({
  slots: z.record(z.string(), z.unknown()).catch({}),
  feedback: z.record(z.string(), z.unknown()).catch({}),
});

export const storedPantryEntry = z.object({ portions: z.number().int() });

/**
 * An item's allergen codes as stored, and whether they say what is in it: a
 * missing or malformed list, or a code this server does not know, is not
 * knowing — and a child with any allergy is not given such an item.
 */
export function allergenCodesOf(value: unknown): { codes: string[]; known: boolean } {
  if (!Array.isArray(value)) return { codes: [], known: false };
  const codes = value.filter((code): code is string => typeof code === 'string');
  const known = codes.length === value.length && codes.every(isAllergen);
  return { codes, known };
}

export function householdCollection(
  store: Firestore,
  householdId: string,
  collection: string,
): CollectionReference {
  return store.collection(HOUSEHOLDS).doc(householdId).collection(collection);
}

/** `{childId}_{YYYY-Www}`, the plan's id. */
export function planIdOf(childId: string, week: string): string {
  return `${childId}_${week}`;
}

/** `{childId}_{YYYY-MM-DD}`, a packed day's id. */
export function packedIdOf(childId: string, date: string): string {
  return `${childId}_${date}`;
}

export interface LunchWeek {
  readonly key: string;
  readonly monday: string;
}

/** The week [text] names, or this week when it names none; refuses a week that does not exist. */
export function lunchWeekOf(text: string | undefined, today: string): LunchWeek {
  const monday =
    text === undefined
      ? mondayOf(today)
      : text.includes('W')
        ? mondayOfWeek(text)
        : parseDay(text) === null
          ? null
          : mondayOf(text);
  if (monday === null) {
    throw new AssistantRefusal(
      'badRequest',
      'badWeek',
      'That is not a week in the calendar. Send an ISO week as YYYY-Www or a day as YYYY-MM-DD.',
    );
  }
  return { key: weekKeyOf(monday), monday };
}

/** The `YYYY-MM-DD` of school day [day] (Monday 1) in the week starting [monday]. */
export function dateOfDay(monday: string, day: number): string {
  return addDays(monday, day - 1);
}

/** `{day}_{slot}`, as a plan keys its compartments. */
export function slotKeyOf(day: number, slot: LunchSlotName): string {
  return `${String(day)}_${slot}`;
}

/** Whether [value] can name a document: a stored id this server did not check may not. */
export function isDocumentId(value: unknown): value is string {
  return documentId.safeParse(value).success;
}

/** Reads one document, inside a transaction or not. */
export type Read = (ref: DocumentReference) => Promise<DocumentSnapshot>;

export const directRead: Read = (ref) => ref.get();

export interface LunchChild {
  readonly id: string;
  readonly firstName: string;
  readonly rules: ChildFoodRules;
}

/**
 * The child a lunch is for and their food rules, read the way the rules'
 * `isLunchChild` and `lunchAvoidFor` read them: a family profile marked as a
 * child, its allergies and diet, and its school when that school exists and
 * is nut-free. A profile that cannot be read refuses rather than reading as
 * no allergies.
 */
export async function readLunchChild(
  read: Read,
  store: Firestore,
  householdId: string,
  childId: string,
): Promise<LunchChild> {
  const household = store.collection(HOUSEHOLDS).doc(householdId);
  const [profileSnapshot, memberSnapshot] = await Promise.all([
    read(household.collection(FAMILY_PROFILES).doc(childId)),
    read(household.collection(MEMBERS).doc(childId)),
  ]);
  if (profileSnapshot.get('isChild') !== true) {
    throw new AssistantRefusal(
      'notFound',
      'notAChild',
      'There is no child with that member id in this household. Use the id of a member get_household marks as a child.',
    );
  }
  const profile = storedProfile.safeParse(profileSnapshot.data());
  if (!profile.success) {
    throw new AssistantRefusal(
      'conflict',
      'foodRulesUnreadable',
      "NestPrep cannot read this child's food rules, so it will not plan their lunches here. Check their profile in the NestPrep app.",
    );
  }
  const schoolId = profile.data.schoolId;
  const nutFreeSchools = new Set<string>();
  if (isDocumentId(schoolId)) {
    const school = await read(household.collection(SCHOOLS).doc(schoolId));
    if (school.exists && storedSchool.safeParse(school.data()).data?.nutFree === true) {
      nutFreeSchools.add(schoolId);
    }
  }
  const displayName: unknown = memberSnapshot.get('displayName');
  return {
    id: childId,
    firstName: typeof displayName === 'string' ? (displayName.trim().split(/\s+/)[0] ?? '') : '',
    rules: childFoodRules(profile.data, nutFreeSchools),
  };
}
