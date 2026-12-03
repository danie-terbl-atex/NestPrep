import {
  FieldValue,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore';
import { z } from 'zod';

import { daysBetween } from '../../../../calendar_sync/zoned_time';
import { type FrameRecipeLink } from '../../../../frames/frame_day';
import { readFamilySize } from '../../../../frames/frame_reads';
import {
  frameRecipeMeal,
  frameRecipeOf,
  mealIdOf,
  recipeRef,
} from '../../../../frames/frame_recipes';
import { normalisedName } from '../../../../home_care/restock_decision';
import { householdRef } from '../../../../household/documents';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity, type ActivityTarget } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { calendarDate, documentId, isDocumentId } from '../../validators';
import {
  MEAL_NAME_LIMIT,
  WEEK_SLOT_LIMIT,
  filledSlotsOf,
  mealSlot,
  mealsOf,
  parsedMeal,
  plansOf,
  slotKeyOf,
  slotKeysOf,
  toToolMeal,
  todayOf,
  toolMeal,
  weekStartOf,
  type ToolMeal,
} from './meal_documents';
import { notFoundRecipe, recipeLinkOf } from './recipe_documents';

/** How far back and ahead of today a slot may be planned, in days. */
export const PLAN_DAYS_BACK = 31;
export const PLAN_DAYS_AHEAD = 366;

const input = z.strictObject({
  date: calendarDate.describe('The day, YYYY-MM-DD, worked out from today in get_household.'),
  slot: mealSlot,
  recipe_id: documentId
    .optional()
    .describe('Plan a recipe, by its id from search_recipes (own or catalogue).'),
  meal_id: documentId
    .optional()
    .describe('Plan a meal already in the library, by its id from list_meals or get_meal_plan.'),
  meal_name: z
    .string()
    .trim()
    .min(1)
    .max(MEAL_NAME_LIMIT)
    .optional()
    .describe(
      'Plan something by name, with no recipe: "Takeaway", "Leftovers". A name the library already has is reused.',
    ),
});

const output = z.object({
  week_start: z.string(),
  date: z.string(),
  slot: z.string(),
  meal: toolMeal,
  meal_created: z.boolean(),
  replaced: toolMeal.nullable(),
});

interface ChosenMeal {
  readonly ref: DocumentReference;
  readonly meal: ToolMeal;
  readonly write: Record<string, unknown> | null;
  readonly created: boolean;
}

/**
 * `plan_meal` (assistants ADR-0007; meal-planning ADR-0001, ADR-0002;
 * recipes ADR-0003 §6, ADR-0007 §6): fills one slot the way the app does. A
 * recipe becomes its meal `recipe-<id>` — made in full, scaled to the family
 * as the app scales it, the first time, and only its ingredients refreshed
 * after (`planFrameMeal`'s writes) — a name is found in the library or added
 * to it, and only the one slot key of the week moves. What the slot held
 * before is answered back.
 */
export const planMeal: AssistantTool<typeof input, typeof output> = {
  name: 'plan_meal',
  title: 'Plan a meal',
  description:
    'Puts a meal in one slot of the NestPrep household\'s meal plan: a date (YYYY-MM-DD, from today in get_household) and breakfast, lunch or dinner, with exactly one of recipe_id (from search_recipes), meal_id (from list_meals) or meal_name (anything typed, e.g. "Takeaway"; a name already in the library is reused). A planned recipe\'s ingredients are scaled to the household and feed the grocery plans. If the slot already holds a different meal it is replaced, and replaced says what was there: check get_meal_plan and confirm with the member before overwriting. Dates up to a month back and a year ahead.',
  scope: 'meals:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'meals:write', now);
    const named = [args.recipe_id, args.meal_id, args.meal_name].filter(
      (value) => value !== undefined,
    );
    if (named.length !== 1) {
      throw new AssistantRefusal(
        'badRequest',
        'oneMealNeeded',
        'Give exactly one of recipe_id, meal_id or meal_name.',
      );
    }
    requireInReach(args.date, todayOf(access.household, now));
    const link = args.recipe_id === undefined ? null : recipeLinkOf(args.recipe_id);
    if (args.recipe_id !== undefined && link === null) throw notFoundRecipe();
    const home = householdRef(store, principal.householdId);
    const familySize = link === null ? 0 : await readFamilySize(home);
    await consumeWriteAllowance(store, principal, now);

    const weekStart = weekStartOf(args.date);
    const key = slotKeyOf(args.date, args.slot);
    const planRef = plansOf(home).doc(weekStart);
    return store.runTransaction(async (transaction) => {
      const plan = (await transaction.get(planRef)).data();
      const chosen =
        link !== null
          ? await recipeMeal(transaction, store, home, link, access.memberId, familySize)
          : args.meal_id !== undefined
            ? await libraryMeal(transaction, home, args.meal_id)
            : await namedMeal(transaction, home, args.meal_name ?? '', access.memberId);
      const keys = slotKeysOf(plan);
      if (!keys.includes(key) && keys.length >= WEEK_SLOT_LIMIT) {
        throw new AssistantRefusal(
          'conflict',
          'weekFull',
          'That week of the plan cannot take another slot. Clear one in the NestPrep app first.',
        );
      }
      const previousId = filledSlotsOf(plan)[key];
      const replaced =
        previousId === undefined || previousId === chosen.ref.id
          ? null
          : await previousMeal(transaction, home, previousId);

      if (chosen.write !== null) {
        if (chosen.created) transaction.create(chosen.ref, chosen.write);
        else transaction.update(chosen.ref, chosen.write);
      }
      transaction.set(planRef, { slots: { [key]: chosen.ref.id } }, { merge: true });
      const targets: ActivityTarget[] = [{ kind: 'mealPlan', id: weekStart }];
      if (chosen.write !== null) targets.push({ kind: 'meal', id: chosen.ref.id });
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'plan_meal',
        targets,
        now,
      );
      return {
        week_start: weekStart,
        date: args.date,
        slot: args.slot,
        meal: chosen.meal,
        meal_created: chosen.created,
        replaced,
      };
    });
  },
};

function requireInReach(date: string, today: string): void {
  const days = daysBetween(today, date);
  if (days < -PLAN_DAYS_BACK || days > PLAN_DAYS_AHEAD) {
    throw new AssistantRefusal(
      'badRequest',
      'dateOutOfReach',
      'Meals can be planned from a month ago to a year ahead. Work the date out from today in get_household.',
    );
  }
}

async function recipeMeal(
  transaction: Transaction,
  store: Firestore,
  home: DocumentReference,
  link: FrameRecipeLink,
  memberId: string,
  familySize: number,
): Promise<ChosenMeal> {
  const ref = mealsOf(home).doc(mealIdOf(link));
  const [stored, existing] = await Promise.all([
    transaction.get(recipeRef(store, home, link)),
    transaction.get(ref),
  ]);
  const recipe = frameRecipeOf(link, stored.data());
  if (recipe === null) throw notFoundRecipe();
  const fields = frameRecipeMeal(link, recipe, memberId, familySize);
  const meal = existing.exists ? parsedMeal(existing.data()) : null;
  if (existing.exists) {
    return {
      ref,
      meal: toToolMeal(ref.id, meal ?? fields),
      write: { ingredients: fields.ingredients },
      created: false,
    };
  }
  return {
    ref,
    meal: toToolMeal(ref.id, fields),
    write: { ...fields, createdAt: FieldValue.serverTimestamp() },
    created: true,
  };
}

async function libraryMeal(
  transaction: Transaction,
  home: DocumentReference,
  mealId: string,
): Promise<ChosenMeal> {
  const ref = mealsOf(home).doc(mealId);
  const meal = parsedMeal((await transaction.get(ref)).data());
  if (meal === null) {
    throw new AssistantRefusal(
      'notFound',
      'mealNotFound',
      'There is no meal with that id in this NestPrep household. Use an id from list_meals.',
    );
  }
  return { ref, meal: toToolMeal(ref.id, meal), write: null, created: false };
}

async function namedMeal(
  transaction: Transaction,
  home: DocumentReference,
  name: string,
  memberId: string,
): Promise<ChosenMeal> {
  const nameKey = normalisedName(name);
  const same = await transaction.get(mealsOf(home).where('nameKey', '==', nameKey).limit(1));
  const found = same.docs[0];
  const meal = found === undefined ? null : parsedMeal(found.data());
  if (found !== undefined && meal !== null) {
    return { ref: found.ref, meal: toToolMeal(found.id, meal), write: null, created: false };
  }
  const ref = mealsOf(home).doc();
  return {
    ref,
    meal: { id: ref.id, name, recipe_id: null, recipe_kind: null },
    write: {
      name,
      nameKey,
      addedBy: memberId,
      createdAt: FieldValue.serverTimestamp(),
      ingredients: [],
    },
    created: true,
  };
}

async function previousMeal(
  transaction: Transaction,
  home: DocumentReference,
  mealId: string,
): Promise<ToolMeal> {
  const meal = isDocumentId(mealId)
    ? parsedMeal((await transaction.get(mealsOf(home).doc(mealId))).data())
    : null;
  return meal === null
    ? { id: mealId, name: '', recipe_id: null, recipe_kind: null }
    : toToolMeal(mealId, meal);
}
