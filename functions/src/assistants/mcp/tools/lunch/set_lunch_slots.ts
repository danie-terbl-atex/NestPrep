import { FieldPath, FieldValue, type CollectionReference } from 'firebase-admin/firestore';
import { z } from 'zod';

import { knownZoneOr, wallClockOf } from '../../../../calendar_sync/zoned_time';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { documentId, isDocumentId } from '../../validators';
import {
  LUNCH_FAVOURITES,
  LUNCH_ITEMS,
  LUNCH_PLANS,
  LUNCH_SLOTS,
  allergenCodesOf,
  childIdInput,
  dateOfDay,
  householdCollection,
  lunchSlot,
  lunchWeekOf,
  planIdOf,
  readLunchChild,
  schoolDay,
  slotKeyOf,
  storedFavourite,
  storedLunchItem,
  storedPick,
  storedPlan,
  weekInput,
  type LunchSlotName,
  type StoredLunchItem,
} from './lunch_documents';
import { conflictSentence, isDislikedBy, lunchConflictFor, showsWhyUnsafe } from './lunch_safety';

/** Every compartment of a school week. */
const WEEK_SLOTS = 25;

const input = z.strictObject({
  child_id: childIdInput,
  week: weekInput.optional(),
  picks: z
    .array(
      z.strictObject({
        day: schoolDay,
        slot: lunchSlot,
        item_id: documentId
          .nullable()
          .describe(
            'A library item id from list_lunch_items whose slot is this compartment, or null to empty the compartment.',
          ),
      }),
    )
    .min(1)
    .max(WEEK_SLOTS)
    .optional()
    .describe('Compartments to fill, each once. Send this or favourite_id, not both.'),
  favourite_id: documentId
    .optional()
    .describe("One of this child's go-to boxes, from list_lunch_items. Send with days."),
  days: z
    .array(schoolDay)
    .min(1)
    .max(5)
    .optional()
    .describe('With favourite_id: the school days (Monday 1 to Friday 5) to pack it into.'),
});

const slotOutput = z.object({ item_id: z.string(), name: z.string() });

const output = z.object({
  plan_id: z.string(),
  child_id: z.string(),
  week: z.string(),
  monday: z.string(),
  changed: z.array(
    z.object({
      day: z.number(),
      date: z.string(),
      slot: lunchSlot,
      before: slotOutput.nullable(),
      after: slotOutput.nullable(),
      disliked: z.boolean(),
    }),
  ),
  replaced: z.array(
    z.object({
      day: z.number(),
      date: z.string(),
      slot: lunchSlot,
      item_id: z.string(),
      name: z.string(),
    }),
  ),
  unchanged: z.array(z.object({ day: z.number(), slot: lunchSlot })),
});

interface Wanted {
  readonly day: number;
  readonly slot: LunchSlotName;
  readonly itemId: string | null;
}

interface Pick {
  readonly itemId: string;
  readonly name: string;
  readonly allergens: string[];
}

function wantedFromPicks(picks: NonNullable<z.output<typeof input>['picks']>): Wanted[] {
  const seen = new Set<string>();
  for (const pick of picks) {
    const key = slotKeyOf(pick.day, pick.slot);
    if (seen.has(key)) {
      throw new AssistantRefusal(
        'badRequest',
        'duplicatePick',
        `Day ${String(pick.day)} ${pick.slot} is named twice. Name each compartment once.`,
      );
    }
    seen.add(key);
  }
  return picks.map((pick) => ({ day: pick.day, slot: pick.slot, itemId: pick.item_id }));
}

function samePick(a: Pick | null, b: Pick | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.itemId === b.itemId &&
    a.name === b.name &&
    a.allergens.length === b.allergens.length &&
    a.allergens.every((code, index) => b.allergens[index] === code)
  );
}

function storedPickOf(value: unknown): Pick | null {
  const pick = storedPick.safeParse(value);
  if (!pick.success) return null;
  return {
    itemId: pick.data.itemId,
    name: pick.data.name,
    allergens: allergenCodesOf(pick.data.allergens).codes,
  };
}

/**
 * `set_lunch_slots` (assistants ADR-0007; lunch-box ADR-0001, ADR-0003,
 * ADR-0010): fills compartments of one child's school week from the
 * library, or packs a go-to box into whole days the way the app's
 * `packFavourite` does — the library item as it is now, and compartments the
 * box leaves empty emptied.
 *
 * The Admin SDK skips the rules' `lunchAvoidFor`, so every compartment asked
 * for is checked against the child's food rules, read in the same
 * transaction (`readLunchChild`, `lunchConflictFor`); one unsafe pick refuses
 * the whole call and writes nothing. The write names only the slot keys that
 * change, as the app's `_writePlan` does, so `feedback` and every other key
 * survive; a recipe reaches a box only as its library item.
 */
export const setLunchSlots: AssistantTool<typeof input, typeof output> = {
  name: 'set_lunch_slots',
  title: 'Plan lunch box compartments',
  description:
    "Plans one child's NestPrep school lunch boxes for a week (Monday 1 to Friday 5). Either send picks — each a day, a compartment (main, fruit, veg, snack, treat) and a library item_id from list_lunch_items for that compartment, or null to empty it — or send favourite_id and days to pack one of the child's go-to boxes into those whole days (compartments the go-to box leaves empty are emptied, as in the app). Every item is checked against the child's allergies, nut-free rules (an allergy, their diet or their school) and allergens nobody recorded: if anything is not safe the whole call is refused, nothing is written, and the answer names the item (and the allergen, when this connection was given allergies). A filled compartment that gets a different item is overwritten and listed in replaced: confirm with the member before replacing what is planned. child_id is a child's member id from get_household; week is YYYY-Www or any YYYY-MM-DD in it, and defaults to this week.",
  scope: 'lunch:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'lunch:write', now);
    if ((args.picks === undefined) === (args.favourite_id === undefined)) {
      throw new AssistantRefusal(
        'badRequest',
        'picksOrFavourite',
        'Send either picks or favourite_id with days, not both and not neither.',
      );
    }
    if ((args.favourite_id === undefined) !== (args.days === undefined)) {
      throw new AssistantRefusal(
        'badRequest',
        'daysWithFavourite',
        'days goes with favourite_id, and favourite_id needs days.',
      );
    }
    const days = [...new Set(args.days ?? [])].sort((a, b) => a - b);
    const today = wallClockOf(now, knownZoneOr(access.household.timeZone)).date;
    const week = lunchWeekOf(args.week, today);
    const planId = planIdOf(args.child_id, week.key);
    await consumeWriteAllowance(store, principal, now);
    const collection = (name: string): CollectionReference =>
      householdCollection(store, principal.householdId, name);
    const planRef = collection(LUNCH_PLANS).doc(planId);

    return store.runTransaction(async (transaction) => {
      const child = await readLunchChild(
        (ref) => transaction.get(ref),
        store,
        principal.householdId,
        args.child_id,
      );

      let wanted: Wanted[];
      if (args.favourite_id === undefined) {
        wanted = wantedFromPicks(args.picks ?? []);
      } else {
        const snapshot = await transaction.get(collection(LUNCH_FAVOURITES).doc(args.favourite_id));
        const favourite = storedFavourite.safeParse(snapshot.data());
        if (!snapshot.exists || !favourite.success || favourite.data.childId !== args.child_id) {
          throw new AssistantRefusal(
            'notFound',
            'favouriteNotFound',
            "That is not one of this child's go-to boxes. Use a favourite id list_lunch_items gives for this child.",
          );
        }
        const picks = favourite.data.picks;
        wanted = days.flatMap((day) =>
          LUNCH_SLOTS.map((slot) => ({
            day,
            slot,
            itemId: storedPick.safeParse(picks[slot]).data?.itemId ?? null,
          })),
        );
      }

      const itemIds = [
        ...new Set(wanted.flatMap((pick) => (pick.itemId === null ? [] : [pick.itemId]))),
      ].filter(isDocumentId);
      const [planSnapshot, ...itemSnapshots] = await transaction.getAll(
        planRef,
        ...itemIds.map((id) => collection(LUNCH_ITEMS).doc(id)),
      );
      const library: Record<string, StoredLunchItem | undefined> = {};
      for (const snapshot of itemSnapshots) {
        const item = storedLunchItem.safeParse(snapshot.data());
        if (snapshot.exists && item.success) library[snapshot.id] = item.data;
      }

      const conflicts = new Set<string>();
      const next = wanted.map((pick): Wanted & { after: Pick | null; disliked: boolean } => {
        if (pick.itemId === null) return { ...pick, after: null, disliked: false };
        const item = library[pick.itemId];
        if (item === undefined) {
          throw new AssistantRefusal(
            'notFound',
            'itemNotFound',
            `There is no lunch item ${pick.itemId} in this household's library. Use ids from list_lunch_items.`,
          );
        }
        if (args.favourite_id === undefined && item.slot !== pick.slot) {
          throw new AssistantRefusal(
            'badRequest',
            'wrongSlot',
            `"${item.name}" is a ${item.slot} item, so it cannot go in the ${pick.slot} compartment.`,
          );
        }
        if (args.favourite_id === undefined && item.archived) {
          throw new AssistantRefusal(
            'badRequest',
            'itemPutAway',
            `"${item.name}" was put away from the lunch library. Bring it back in the NestPrep app first.`,
          );
        }
        const conflict = lunchConflictFor(child.rules, item);
        if (conflict !== null)
          conflicts.add(
            conflictSentence(item.name, child.firstName, conflict, showsWhyUnsafe(principal)),
          );
        return {
          ...pick,
          after: {
            itemId: pick.itemId,
            name: item.name,
            allergens: allergenCodesOf(item.allergens).codes,
          },
          disliked: isDislikedBy(child.rules, item.name),
        };
      });
      if (conflicts.size > 0) {
        throw new AssistantRefusal(
          'conflict',
          'notSafeForChild',
          `${[...conflicts].join(' ')} Nothing was changed.`,
        );
      }

      const current = storedPlan.safeParse(planSnapshot?.data() ?? {}).data?.slots ?? {};
      const result: z.input<typeof output> = {
        plan_id: planId,
        child_id: args.child_id,
        week: week.key,
        monday: week.monday,
        changed: [],
        replaced: [],
        unchanged: [],
      };
      const slots: Record<string, unknown> = {};
      for (const pick of next) {
        const key = slotKeyOf(pick.day, pick.slot);
        const before = storedPickOf(current[key]);
        if (samePick(before, pick.after)) {
          result.unchanged.push({ day: pick.day, slot: pick.slot });
          continue;
        }
        const date = dateOfDay(week.monday, pick.day);
        slots[key] = pick.after ?? FieldValue.delete();
        result.changed.push({
          day: pick.day,
          date,
          slot: pick.slot,
          before: before === null ? null : { item_id: before.itemId, name: before.name },
          after: pick.after === null ? null : { item_id: pick.after.itemId, name: pick.after.name },
          disliked: pick.disliked,
        });
        if (before !== null) {
          result.replaced.push({
            day: pick.day,
            date,
            slot: pick.slot,
            item_id: before.itemId,
            name: before.name,
          });
        }
      }
      if (result.changed.length === 0) return result;

      transaction.set(
        planRef,
        { childId: args.child_id, week: week.key, weekStart: week.monday, slots },
        {
          mergeFields: [
            'childId',
            'week',
            'weekStart',
            ...Object.keys(slots).map((key) => new FieldPath('slots', key)),
          ],
        },
      );
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'set_lunch_slots',
        [{ kind: 'lunchPlan', id: planId }],
        now,
      );
      return result;
    });
  },
};
