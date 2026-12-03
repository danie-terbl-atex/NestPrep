import type { DocumentData, Firestore, Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';

import { addDays, weekdayOf } from '../../../../calendar_sync/zoned_time';
import { CLAIM_WINDOW_DAYS } from '../../../../chore_points/chore_eligibility';
import { isOccurrence, storedRecurrence } from '../../../../chore_points/occurrence_check';
import { KID_ROUTINE_SLOTS } from '../../../../frames/frame_kid_routines';
import { kidRoutineRef } from '../../../../kid_routines/routine_refs';
import { readFlag } from '../../../../shared/feature_flags';
import { AssistantRefusal } from '../../../principal';
import { timeOf } from '../../validators';

/**
 * A kid routine as the stars tools read and write it (assistants ADR-0007,
 * kid-routines ADR-0001). The rules cannot look inside `steps`, so the
 * limits the Dart `KidRoutine` keeps are kept here, and a step or part keeps
 * every key it was stored with — one a newer build added survives an edit.
 */

export { KID_ROUTINE_SLOTS };

export const ROUTINE_NAME_LIMIT = 40;
export const ROUTINE_KID_LIMIT = 12;
export const ROUTINE_STEP_LIMIT = 12;
export const STEP_TITLE_LIMIT = 40;
export const STEP_NOTE_LIMIT = 120;
export const STEP_PART_LIMIT = 8;
export const PART_TEXT_LIMIT = 40;
export const ROUTINE_MAX_POINTS = 20;

/** A step as `KidRoutineStep.toJson` writes it; picture and note only when set. */
export const KID_ROUTINE_STEP_KEYS = ['id', 'title', 'picture', 'note', 'parts'] as const;
/** A part as `KidRoutinePart.toJson` writes it; picture only when set. */
export const KID_ROUTINE_PART_KEYS = ['id', 'text', 'picture', 'weekdays'] as const;

/** Every weekday, Monday 1 to Sunday 7, as the app's rule counts them. */
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

/** A sticker id from the app's bundled library: `brush-teeth`, `get-dressed`. */
export const pictureId = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'a picture id from list_kid_routines')
  .max(64);

const storedPart = z.looseObject({
  id: z.string(),
  text: z.string(),
  picture: z.string().nullish(),
  weekdays: z.array(z.number().int()).catch([]).default([]),
});
export type StoredPart = z.infer<typeof storedPart>;

const storedStep = z.looseObject({
  id: z.string(),
  title: z.string(),
  picture: z.string().nullish(),
  note: z.string().nullish(),
  parts: z.array(storedPart).catch([]).default([]),
});
export type StoredStep = z.infer<typeof storedStep>;

export const storedKidRoutine = z.object({
  name: z.string(),
  slot: z.enum(KID_ROUTINE_SLOTS).catch('morning'),
  kidIds: z.array(z.string()).default([]),
  firstDate: z.string(),
  recurrence: storedRecurrence.nullable().catch(null).default(null),
  finishBy: z.number().int().min(0).max(1439).nullable().catch(null).default(null),
  points: z.number().int().min(0).max(ROUTINE_MAX_POINTS).catch(0).default(0),
  steps: z.array(storedStep),
});
export type StoredKidRoutine = z.infer<typeof storedKidRoutine>;

/** Refuses every kid routine call while the `kidRoutines` flag is off. */
export async function requireKidRoutinesOn(store: Firestore): Promise<void> {
  if (await readFlag(store, 'kidRoutines')) return;
  throw new AssistantRefusal(
    'forbidden',
    'kidRoutinesOff',
    'Kid routines are not switched on in NestPrep yet.',
  );
}

/** The routine and the document exactly as stored, read on [transaction], or `notFound`. */
export async function readKidRoutine(
  transaction: Transaction,
  store: Firestore,
  householdId: string,
  routineId: string,
): Promise<{ routine: StoredKidRoutine; raw: DocumentData }> {
  const snapshot = await transaction.get(kidRoutineRef(store, householdId, routineId));
  const raw = snapshot.data();
  const routine = storedKidRoutine.safeParse(raw);
  if (raw === undefined || !routine.success) {
    throw new AssistantRefusal(
      'notFound',
      'routineNotFound',
      'That routine does not exist. list_kid_routines gives the ids.',
    );
  }
  return { routine: routine.data, raw };
}

/**
 * The weekdays a routine runs on, the Dart `KidRoutineDraft._weekdaysOf`: a
 * weekly rule's days, or its first day's; every day for a daily one; the
 * first day's for a one-off.
 */
export function weekdaysOf(routine: Pick<StoredKidRoutine, 'firstDate' | 'recurrence'>): number[] {
  const rule = routine.recurrence;
  if (rule === null) return [weekdayOf(routine.firstDate)];
  if (rule.frequency === 'daily') return [...EVERY_DAY];
  return rule.weekdays.length === 0
    ? [weekdayOf(routine.firstDate)]
    : [...rule.weekdays].sort((a, b) => a - b);
}

/** The weekly rule the app saves a routine's days as. */
export function weeklyOn(weekdays: readonly number[]): z.infer<typeof storedRecurrence> {
  return {
    frequency: 'weekly',
    interval: 1,
    weekdays: [...new Set(weekdays)].sort((a, b) => a - b),
    until: null,
  };
}

/** Whether [date] is one of the routine's days. */
export function fallsOn(routine: StoredKidRoutine, date: string): boolean {
  return isOccurrence(routine.firstDate, routine.recurrence, date);
}

/**
 * The next free id after [used], the way the app numbers a new step (`s3`)
 * or part (`p2`): one past the count, skipping any taken. Adds it to [used].
 */
export function nextIdIn(prefix: 's' | 'p', used: Set<string>): string {
  let next = used.size + 1;
  while (used.has(`${prefix}${String(next)}`)) next += 1;
  const id = `${prefix}${String(next)}`;
  used.add(id);
  return id;
}

/** A step or part as the Dart converters write it: a missing picture or note is left out. */
export function withoutEmpty(value: Readonly<Record<string, unknown>>): DocumentData {
  const { picture, note, ...rest } = value;
  return {
    ...rest,
    ...(typeof picture === 'string' ? { picture } : {}),
    ...(typeof note === 'string' ? { note } : {}),
  };
}

/** [value] as JSON with every map's keys sorted: Firestore hands maps back in its own key order. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner,
  );
}

/** Today and the week behind it: the days a tick can still earn stars (todos ADR-0003). */
export function inStarWindow(date: string, today: string): 'ok' | 'future' | 'tooLongAgo' {
  if (date > today) return 'future';
  if (date < addDays(today, -CLAIM_WINDOW_DAYS)) return 'tooLongAgo';
  return 'ok';
}

export const toolPart = z.object({
  id: z.string(),
  text: z.string(),
  picture: z.string().nullable(),
  weekdays: z.array(z.number().int()).describe('ISO weekdays it applies on; empty is every day.'),
  on_date: z.boolean(),
});

export const toolStep = z.object({
  id: z.string(),
  title: z.string(),
  picture: z.string().nullable(),
  note: z.string().nullable(),
  parts: z.array(toolPart),
});

export const toolKidRoutine = z.object({
  id: z.string(),
  name: z.string(),
  slot: z.enum(KID_ROUTINE_SLOTS),
  kid_ids: z.array(z.string()),
  first_date: z.string(),
  weekdays: z.array(z.number().int()),
  finish_by: z.string().nullable().describe('HH:MM on the household wall clock, or null.'),
  points: z.number().int(),
  on_date: z.boolean().describe('Whether the routine runs on the date asked about.'),
  steps: z.array(toolStep),
});
export type ToolKidRoutine = z.infer<typeof toolKidRoutine>;

/** A routine as the tools answer with it, its parts marked for [date]'s weekday. */
export function toToolKidRoutine(
  id: string,
  routine: StoredKidRoutine,
  date: string,
): ToolKidRoutine {
  const weekday = weekdayOf(date);
  return {
    id,
    name: routine.name,
    slot: routine.slot,
    kid_ids: routine.kidIds,
    first_date: routine.firstDate,
    weekdays: weekdaysOf(routine),
    finish_by: routine.finishBy === null ? null : timeOf(routine.finishBy),
    points: routine.points,
    on_date: fallsOn(routine, date),
    steps: routine.steps.map((step) => ({
      id: step.id,
      title: step.title,
      picture: step.picture ?? null,
      note: step.note ?? null,
      parts: step.parts.map((part) => ({
        id: part.id,
        text: part.text,
        picture: part.picture ?? null,
        weekdays: part.weekdays,
        on_date: part.weekdays.length === 0 || part.weekdays.includes(weekday),
      })),
    })),
  };
}
