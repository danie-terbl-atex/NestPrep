import { FieldValue, type CollectionReference } from 'firebase-admin/firestore';
import { z } from 'zod';

import {
  addDays as addCalendarDays,
  knownZoneOr,
  wallClockOf,
} from '../../../../calendar_sync/zoned_time';
import { weekKeyOf, mondayOf } from '../../../../plan_week/iso_week';
import { isoWeekday } from '../../../../school_letter/plain_date';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { calendarDate } from '../../validators';
import {
  LUNCH_PACKED,
  LUNCH_PANTRY,
  LUNCH_PLANS,
  LUNCH_SLOTS,
  childIdInput,
  householdCollection,
  isDocumentId,
  packedIdOf,
  planIdOf,
  readLunchChild,
  slotKeyOf,
  storedPantryEntry,
  storedPick,
  storedPlan,
} from './lunch_documents';

/** How far back a box may still be marked packed: a parent catching up on the week. */
const PACKED_DAYS_BACK = 7;

const input = z.strictObject({
  child_id: childIdInput,
  date: calendarDate.describe('The school day the box was packed for, YYYY-MM-DD.'),
});

const line = z.object({ item_id: z.string(), name: z.string() });

const output = z.object({
  packed_id: z.string(),
  child_id: z.string(),
  date: z.string(),
  week: z.string(),
  already_packed: z.boolean(),
  taken_from_pantry: z.array(line.extend({ portions_left: z.number() })),
  not_from_pantry: z.array(line),
});

/**
 * `mark_lunch_packed` (assistants ADR-0007; lunch-box ADR-0006): records one
 * child's box for one day as packed and, in the same transaction, takes one
 * boxes' worth of each thing in it out of the pantry — exactly the app's
 * `LunchPackCounts.take` and `markPacked` batch: compartments in packing
 * order, only what the pantry still holds, `FieldValue.increment` on the
 * entry. A box already packed is left alone, so nothing is taken twice.
 */
export const markLunchPacked: AssistantTool<typeof input, typeof output> = {
  name: 'mark_lunch_packed',
  title: 'Mark a lunch box packed',
  description:
    "Marks one child's NestPrep school lunch box for one day as packed, which takes one boxes' worth of each thing in it out of the lunch pantry (only what the pantry holds; the rest is listed in not_from_pantry). Marking a box that is already packed changes nothing and says so, so nothing is taken twice. date is YYYY-MM-DD: a school day (Monday to Friday) from a week ago up to today in the household's time zone, with something planned in that box. child_id is a child's member id from get_household. To undo, use the NestPrep app.",
  scope: 'lunch:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, { child_id, date }, now) => {
    const access = await requireAccess(store, principal, 'lunch:write', now);
    const weekday = isoWeekday(date);
    if (weekday > 5) {
      throw new AssistantRefusal(
        'badRequest',
        'notASchoolDay',
        `${date} is a weekend. Lunch boxes are packed Monday to Friday.`,
      );
    }
    const today = wallClockOf(now, knownZoneOr(access.household.timeZone)).date;
    if (date > today) {
      throw new AssistantRefusal(
        'badRequest',
        'notYet',
        `${date} has not come yet in the household's time zone (today is ${today}). Mark a box packed on the day.`,
      );
    }
    if (date < addCalendarDays(today, -PACKED_DAYS_BACK)) {
      throw new AssistantRefusal(
        'badRequest',
        'tooLongAgo',
        `${date} is more than a week ago. Only boxes from the last week can be marked packed.`,
      );
    }
    await consumeWriteAllowance(store, principal, now);
    const week = weekKeyOf(mondayOf(date));
    const packedId = packedIdOf(child_id, date);
    const collection = (name: string): CollectionReference =>
      householdCollection(store, principal.householdId, name);
    const packedRef = collection(LUNCH_PACKED).doc(packedId);
    const planRef = collection(LUNCH_PLANS).doc(planIdOf(child_id, week));

    return store.runTransaction(async (transaction) => {
      await readLunchChild((ref) => transaction.get(ref), store, principal.householdId, child_id);
      const [packedSnapshot, planSnapshot] = await transaction.getAll(packedRef, planRef);
      const result: z.input<typeof output> = {
        packed_id: packedId,
        child_id,
        date,
        week,
        already_packed: false,
        taken_from_pantry: [],
        not_from_pantry: [],
      };
      if (packedSnapshot?.exists === true) return { ...result, already_packed: true };

      const slots = storedPlan.safeParse(planSnapshot?.data() ?? {}).data?.slots ?? {};
      const box = LUNCH_SLOTS.flatMap((slot) => {
        const pick = storedPick.safeParse(slots[slotKeyOf(weekday, slot)]);
        return pick.success ? [pick.data] : [];
      });
      if (box.length === 0) {
        throw new AssistantRefusal(
          'badRequest',
          'emptyBox',
          `Nothing is planned in this child's box for ${date}, so there is nothing to pack. Plan it with set_lunch_slots first.`,
        );
      }

      const pantryIds = [...new Set(box.map((pick) => pick.itemId).filter(isDocumentId))];
      const pantrySnapshots =
        pantryIds.length === 0
          ? []
          : await transaction.getAll(...pantryIds.map((id) => collection(LUNCH_PANTRY).doc(id)));
      const stock: Record<string, number | undefined> = {};
      for (const snapshot of pantrySnapshots) {
        const entry = storedPantryEntry.safeParse(snapshot.data());
        if (snapshot.exists && entry.success) stock[snapshot.id] = entry.data.portions;
      }

      const counts: Record<string, number> = {};
      const taken: string[] = [];
      for (const pick of box) {
        const left = (stock[pick.itemId] ?? 0) - (counts[pick.itemId] ?? 0);
        if (left <= 0) {
          result.not_from_pantry.push({ item_id: pick.itemId, name: pick.name });
          continue;
        }
        counts[pick.itemId] = (counts[pick.itemId] ?? 0) + 1;
        taken.push(pick.itemId);
        result.taken_from_pantry.push({
          item_id: pick.itemId,
          name: pick.name,
          portions_left: left - 1,
        });
      }

      transaction.set(packedRef, {
        childId: child_id,
        date,
        week,
        itemIds: taken,
        by: access.memberId,
        at: FieldValue.serverTimestamp(),
      });
      for (const [itemId, count] of Object.entries(counts)) {
        transaction.update(collection(LUNCH_PANTRY).doc(itemId), {
          portions: FieldValue.increment(-count),
          updatedBy: access.memberId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'mark_lunch_packed',
        [{ kind: 'lunchPacked', id: packedId }],
        now,
      );
      return result;
    });
  },
};
