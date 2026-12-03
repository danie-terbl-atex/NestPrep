import { FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { onCall } from 'firebase-functions/v2/https';

import { householdRef } from '../household/documents';
import { parseInput, requireUid } from '../household/parse_input';
import { db } from '../shared/firestore';
import { objectStore, type ObjectStore } from '../shared/storage';
import { refuseOwnRecipe } from './errors';
import { HOUSEHOLD_RECIPES } from './household_recipe';
import { OWN_SOURCE, deleteHouseholdRecipeInput, recipePhotoPrefix } from './own_recipe';
import { ownRecipeCallerIn } from './own_recipe_caller';

export interface DeleteHouseholdRecipeResult {
  readonly deleted: true;
}

export const deleteHouseholdRecipe = onCall(
  { timeoutSeconds: 30, memory: '256MiB' },
  async (request): Promise<DeleteHouseholdRecipeResult> => {
    const uid = requireUid(request.auth);
    const { householdId, recipeId } = parseInput(deleteHouseholdRecipeInput, request.data);
    const store = db();
    // No flag or premium: a lapsed household can still remove what it added.
    const { memberId } = await ownRecipeCallerIn(store, householdId, uid);

    await deleteOwnRecipe(store, objectStore(), householdId, recipeId);

    logger.info('household recipe deleted', { householdId, recipeId, memberId });
    return { deleted: true };
  },
);

/** What deleting an own recipe found. */
export interface DeletedOwnRecipe {
  readonly existed: boolean;
  readonly unlinkedMeal: boolean;
}

/**
 * The body of `deleteHouseholdRecipe` (recipes ADR-0007), shared with the
 * assistants' `delete_recipe` (assistants ADR-0007): one transaction that
 * refuses anything not `own`, leaves its meal in the library without the
 * link, and removes the recipe; then its photos. Safe to repeat. The caller
 * has already decided who may delete.
 */
export async function deleteOwnRecipe(
  store: Firestore,
  objects: ObjectStore,
  householdId: string,
  recipeId: string,
  also?: (transaction: Transaction, found: DeletedOwnRecipe) => void,
): Promise<DeletedOwnRecipe> {
  const home = householdRef(store, householdId);
  const ref = home.collection(HOUSEHOLD_RECIPES).doc(recipeId);
  const mealRef = home.collection('meals').doc(`recipe-${recipeId}`);
  const found = await store.runTransaction(async (transaction) => {
    const [recipe, meal] = await Promise.all([transaction.get(ref), transaction.get(mealRef)]);
    if (recipe.exists && recipe.get('source') !== OWN_SOURCE) {
      throw refuseOwnRecipe('notOwnRecipe');
    }
    const unlinkedMeal = meal.exists && meal.get('householdRecipeId') === recipeId;
    if (unlinkedMeal) {
      transaction.update(mealRef, { householdRecipeId: FieldValue.delete() });
    }
    if (recipe.exists) transaction.delete(ref);
    const outcome = { existed: recipe.exists, unlinkedMeal };
    also?.(transaction, outcome);
    return outcome;
  });
  await removePhotos(objects, householdId, recipeId);
  return found;
}

export async function removePhotos(
  objects: ObjectStore,
  householdId: string,
  recipeId: string,
): Promise<void> {
  try {
    await objects.deletePrefix(recipePhotoPrefix(householdId, recipeId));
  } catch (error) {
    // The recipe is already gone, so this costs only stray files, never a failed delete.
    logger.warn('household recipe photos not removed', {
      householdId,
      recipeId,
      error: error instanceof Error ? error.name : 'unknown',
    });
  }
}
