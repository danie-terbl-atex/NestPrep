import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';

import { householdRef } from '../../../../household/documents';
import { requireAccess } from '../../../assistant_access';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { calendarDate, isDocumentId } from '../../validators';
import {
  filledSlotsOf,
  mealSlot,
  mealsOf,
  parsedMeal,
  plansOf,
  slotKeyOf,
  toToolMeal,
  toolMeal,
  weekStartOf,
} from './meal_documents';

const input = z.strictObject({
  date: calendarDate.describe('The day, YYYY-MM-DD, worked out from today in get_household.'),
  slot: mealSlot,
});

const output = z.object({
  cleared: z.boolean(),
  was: toolMeal.nullable(),
});

/**
 * `clear_meal_slot` (assistants ADR-0007; meal-planning ADR-0001): empties
 * one slot by removing its one key from the week, as deleting a meal does in
 * the app; the meal stays in the library. An empty slot is left as it is.
 */
export const clearMealSlot: AssistantTool<typeof input, typeof output> = {
  name: 'clear_meal_slot',
  title: 'Clear a meal slot',
  description:
    "Empties one slot of the NestPrep household's meal plan — a date (YYYY-MM-DD, from today in get_household) and breakfast, lunch or dinner — and says what was there. The meal itself stays in the library and can be planned again. Confirm with the member first. A slot that is already empty is left alone and cleared is false.",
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
    await consumeWriteAllowance(store, principal, now);
    const home = householdRef(store, principal.householdId);
    const weekStart = weekStartOf(args.date);
    const key = slotKeyOf(args.date, args.slot);
    const planRef = plansOf(home).doc(weekStart);

    return store.runTransaction(async (transaction) => {
      const mealId = filledSlotsOf((await transaction.get(planRef)).data())[key];
      if (mealId === undefined) return { cleared: false, was: null };
      const meal = isDocumentId(mealId)
        ? parsedMeal((await transaction.get(mealsOf(home).doc(mealId))).data())
        : null;
      transaction.update(planRef, { [`slots.${key}`]: FieldValue.delete() });
      recordActivity(
        transaction,
        store,
        { principal, memberId: access.memberId },
        'clear_meal_slot',
        [{ kind: 'mealPlan', id: weekStart }],
        now,
      );
      return {
        cleared: true,
        was:
          meal === null
            ? { id: mealId, name: '', recipe_id: null, recipe_kind: null }
            : toToolMeal(mealId, meal),
      };
    });
  },
};
