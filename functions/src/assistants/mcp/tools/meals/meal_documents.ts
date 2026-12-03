import type { CollectionReference, DocumentReference, Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';

import { wallClockOf, knownZoneOr } from '../../../../calendar_sync/zoned_time';
import { MEAL_SLOTS, mondayOf, type MealSlot } from '../../../../frames/frame_day';
import { MEALS, MEAL_PLANS, planSlotKey } from '../../../../frames/frame_recipes';
import type { HouseholdDocument } from '../../../../household/documents';
import { isDocumentId } from '../../validators';

/**
 * The meal library and the week plan as the app writes them (meal-planning
 * ADR-0001, ADR-0002; recipes ADR-0003 §6, ADR-0007 §6): `meals/{id}` with the
 * keys `Meal.toJson` writes — a recipe's meal at `recipe-<recipeId>`, its link
 * set once — and `mealPlans/{monday}` holding only `slots`,
 * `"<isoWeekday>_<slot>"` → meal id, where an empty string is an empty slot.
 */

/** A meal a person typed, as `Meal.named(...).toJson()` writes it. */
export const PLAIN_MEAL_KEYS = ['name', 'nameKey', 'addedBy', 'createdAt', 'ingredients'] as const;
/** The links a recipe's meal carries one of, set at create and never again. */
export const MEAL_LINK_KEYS = ['recipeId', 'householdRecipeId'] as const;
/** What planning a recipe again moves on its meal: the rules' ingredients-only update. */
export const MEAL_INGREDIENT_UPDATE_KEYS = ['ingredients'] as const;
/** One line of a meal, as `MealIngredient.toJson` writes it. */
export const MEAL_LINE_KEYS = ['name', 'amount', 'unit'] as const;
export const MEAL_PLAN_KEYS = ['slots'] as const;

/** As many meals as the app's library reads. */
export const MEAL_READ_LIMIT = 500;
/** A meal name typed through an assistant; the recipe name's own bound. */
export const MEAL_NAME_LIMIT = 60;
/** Every slot a week has: seven days, three meals. */
export const WEEK_SLOT_LIMIT = 21;

export const storedMeal = z.object({
  name: z.string().trim().min(1),
  nameKey: z.string().catch(''),
  addedBy: z.string().catch(''),
  ingredients: z
    .array(
      z.object({
        name: z.string(),
        amount: z.number().nullable().catch(null),
        unit: z.string().nullable().catch(null),
      }),
    )
    .catch([]),
  recipeId: z.string().optional().catch(undefined),
  householdRecipeId: z.string().optional().catch(undefined),
});
export type StoredMeal = z.infer<typeof storedMeal>;

const storedPlan = z.object({
  slots: z.record(z.string(), z.unknown()).catch({}),
});

export function mealsOf(home: DocumentReference): CollectionReference {
  return home.collection(MEALS);
}

export function plansOf(home: DocumentReference): CollectionReference {
  return home.collection(MEAL_PLANS);
}

export function parsedMeal(data: unknown): StoredMeal | null {
  const meal = storedMeal.safeParse(data);
  return meal.success ? meal.data : null;
}

/** The filled slots of a stored plan: string values only, empty ones left out. */
export function filledSlotsOf(data: unknown): Record<string, string> {
  const plan = storedPlan.safeParse(data ?? {});
  if (!plan.success) return {};
  return Object.fromEntries(
    Object.entries(plan.data.slots).flatMap(([key, value]) =>
      typeof value === 'string' && value !== '' ? [[key, value] as const] : [],
    ),
  );
}

/** Every key the stored plan's map holds, filled or not — what the rules count. */
export function slotKeysOf(data: unknown): string[] {
  const plan = storedPlan.safeParse(data ?? {});
  return plan.success ? Object.keys(plan.data.slots) : [];
}

export function weekStartOf(date: string): string {
  return mondayOf(date);
}

export function slotKeyOf(date: string, slot: MealSlot): string {
  return planSlotKey(date, slot);
}

export function todayOf(household: HouseholdDocument, now: Date): string {
  return wallClockOf(now, knownZoneOr(household.timeZone)).date;
}

export const mealSlot = z
  .enum(MEAL_SLOTS)
  .describe('Which meal of the day: breakfast, lunch or dinner.');

export const toolMeal = z.object({
  id: z.string(),
  name: z.string(),
  recipe_id: z.string().nullable(),
  recipe_kind: z.enum(['own', 'catalogue']).nullable(),
});
export type ToolMeal = z.infer<typeof toolMeal>;

export function toToolMeal(id: string, meal: StoredMeal): ToolMeal {
  if (meal.householdRecipeId !== undefined) {
    return { id, name: meal.name, recipe_id: meal.householdRecipeId, recipe_kind: 'own' };
  }
  if (meal.recipeId !== undefined) {
    return { id, name: meal.name, recipe_id: meal.recipeId, recipe_kind: 'catalogue' };
  }
  return { id, name: meal.name, recipe_id: null, recipe_kind: null };
}

/** The named meals, by id; a missing or malformed one is left out. */
export async function mealsById(
  store: Firestore,
  home: DocumentReference,
  ids: readonly string[],
): Promise<Record<string, ToolMeal>> {
  const unique = [...new Set(ids)].filter(isDocumentId);
  if (unique.length === 0) return {};
  const docs = await store.getAll(...unique.map((id) => mealsOf(home).doc(id)));
  return Object.fromEntries(
    docs.flatMap((doc) => {
      const meal = parsedMeal(doc.data());
      return meal === null ? [] : [[doc.id, toToolMeal(doc.id, meal)] as const];
    }),
  );
}
