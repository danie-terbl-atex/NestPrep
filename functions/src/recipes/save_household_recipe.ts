import {
  FieldValue,
  Timestamp,
  type CollectionReference,
  type DocumentData,
  type Firestore,
  type Transaction,
} from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';

import { normalisedName } from '../home_care/restock_decision';
import { householdRef } from '../household/documents';
import { parseInput, requireUid } from '../household/parse_input';
import { db } from '../shared/firestore';
import { pageLink, pageLinkKey } from '../shared/page_link';
import { objectStore, type ObjectStore } from '../shared/storage';
import { refuseOwnRecipe } from './errors';
import { HOUSEHOLD_RECIPES } from './household_recipe';
import {
  MAX_OWN_RECIPES,
  OWN_SOURCE,
  allergensOfOwnRecipe,
  ownRecipeContent,
  ownRecipePhoto,
  recipePhotoPrefix,
  saveHouseholdRecipeInput,
  type OwnRecipePhotoInput,
  type SaveHouseholdRecipeInput,
} from './own_recipe';
import { ownRecipeEditorIn } from './own_recipe_caller';

export interface SaveHouseholdRecipeResult {
  readonly id: string;
  readonly allergens: readonly string[];
  readonly created: boolean;
}

const TIDY_LOOKUP = 100;
const REPEAT_WINDOW_MS = 15 * 60_000;

const refusalDetails = z.object({ reason: z.string(), recipeId: z.string().optional() });

export const saveHouseholdRecipe = onCall(
  { timeoutSeconds: 30, memory: '256MiB' },
  async (request): Promise<SaveHouseholdRecipeResult> => {
    const uid = requireUid(request.auth);
    const parsed = parseInput(saveHouseholdRecipeInput, request.data);
    const store = db();
    let memberId: string | null = null;
    try {
      memberId = (await ownRecipeEditorIn(store, parsed.householdId, uid)).memberId;
      return await saveOwnRecipe(store, objectStore(), parsed, memberId, new Date());
    } catch (error) {
      if (error instanceof HttpsError) logRefusal(parsed, memberId, error);
      throw error;
    }
  },
);

/**
 * Stages more writes on the save's own transaction once the recipe is staged
 * — the assistant's activity line (assistants ADR-0005).
 */
export type AlsoInSave = (transaction: Transaction, created: boolean) => void;

/**
 * The body of `saveHouseholdRecipe` (recipes ADR-0007), shared with the
 * assistants' `save_recipe` (assistants ADR-0007): public links only, every
 * named photo already uploaded, then one transaction that refuses a twin
 * (`alreadySaved`, naming it) and the 301st, writes the recipe with its
 * allergens derived here and renames its linked meal; stray photos are tidied
 * after. The caller has already decided who may save.
 */
export async function saveOwnRecipe(
  store: Firestore,
  objects: ObjectStore,
  parsed: SaveHouseholdRecipeInput,
  memberId: string,
  now: Date,
  also?: AlsoInSave,
): Promise<SaveHouseholdRecipeResult> {
  const input = withPublicLinks(parsed);
  const kept = photoPaths(input);
  await requireEveryPhoto(objects, kept);

  const created = await store.runTransaction(async (transaction) => {
    const made = await writeRecipe(store, transaction, input, memberId, now);
    also?.(transaction, made);
    return made;
  });
  await tidyRecipePhotos(objects, input.householdId, input.recipeId, kept);

  logger.info('household recipe saved', {
    householdId: input.householdId,
    recipeId: input.recipeId,
    memberId,
    origin: input.origin,
    sourceHost: input.sourceUrl === null ? null : new URL(input.sourceUrl).hostname,
    created,
    deduped: false,
    photos: kept.length / 2,
    lines: input.ingredients.length,
    steps: input.steps.length,
    attemptId: input.attemptId,
    appVersion: input.appVersion,
  });
  return { id: input.recipeId, allergens: allergensOfOwnRecipe(input), created };
}

/**
 * Changes a saved `own` recipe from the copy read inside the transaction, so
 * an edit or photo committed meanwhile is kept, and the photos stay as they
 * are; nothing is tidied, since an upload still in flight is not yet named on
 * the recipe. `rebase` refuses when the stored recipe may not be changed.
 */
export async function updateOwnRecipe(
  store: Firestore,
  householdId: string,
  recipeId: string,
  memberId: string,
  now: Date,
  rebase: (stored: DocumentData | undefined) => SaveHouseholdRecipeInput,
  also?: AlsoInSave,
): Promise<SaveHouseholdRecipeResult> {
  const ref = householdRef(store, householdId).collection(HOUSEHOLD_RECIPES).doc(recipeId);
  const input = await store.runTransaction(async (transaction) => {
    const rebased = withPublicLinks(rebase((await transaction.get(ref)).data()));
    await writeRecipe(store, transaction, rebased, memberId, now);
    also?.(transaction, false);
    return rebased;
  });
  logger.info('household recipe saved', {
    householdId,
    recipeId,
    memberId,
    origin: input.origin,
    created: false,
    deduped: false,
    lines: input.ingredients.length,
    steps: input.steps.length,
  });
  return { id: recipeId, allergens: allergensOfOwnRecipe(input), created: false };
}

function logRefusal(
  input: SaveHouseholdRecipeInput,
  memberId: string | null,
  error: HttpsError,
): void {
  const details = refusalDetails.safeParse(error.details);
  logger.warn('household recipe refused', {
    householdId: input.householdId,
    recipeId: input.recipeId,
    memberId,
    reason: details.success ? details.data.reason : error.code,
    existingRecipeId: details.success ? details.data.recipeId : undefined,
    attemptId: input.attemptId,
    appVersion: input.appVersion,
  });
}

function withPublicLinks(input: SaveHouseholdRecipeInput): SaveHouseholdRecipeInput {
  return {
    ...input,
    sourceUrl: publicLink(input.sourceUrl),
    photo: input.photo === null ? null : withPublicLink(input.photo),
    gallery: input.gallery.map(withPublicLink),
  };
}

function withPublicLink(photo: OwnRecipePhotoInput): OwnRecipePhotoInput {
  return { ...photo, sourceUrl: publicLink(photo.sourceUrl) };
}

function publicLink(raw: string | null): string | null {
  if (raw === null) return null;
  const link = pageLink(raw);
  if (link === null) throw refuseOwnRecipe('sourceLinkNotPublic');
  return link;
}

function photoPaths(input: SaveHouseholdRecipeInput): string[] {
  const photos = [...(input.photo === null ? [] : [input.photo]), ...input.gallery];
  return photos.flatMap((photo) => {
    const { card, hero } = ownRecipePhoto(input.householdId, input.recipeId, photo);
    return [card, hero];
  });
}

async function requireEveryPhoto(objects: ObjectStore, paths: readonly string[]): Promise<void> {
  const found = await Promise.all(paths.map((path) => objects.exists(path)));
  if (found.includes(false)) throw refuseOwnRecipe('recipePhotoMissing');
}

async function writeRecipe(
  store: Firestore,
  transaction: Transaction,
  input: SaveHouseholdRecipeInput,
  memberId: string,
  now: Date,
): Promise<boolean> {
  const home = householdRef(store, input.householdId);
  const recipes = home.collection(HOUSEHOLD_RECIPES);
  const ref = recipes.doc(input.recipeId);
  const mealRef = home.collection('meals').doc(`recipe-${input.recipeId}`);
  const [existing, meal] = await Promise.all([transaction.get(ref), transaction.get(mealRef)]);
  if (existing.exists && existing.get('source') !== OWN_SOURCE) {
    throw refuseOwnRecipe('notOwnRecipe');
  }
  if (!existing.exists) {
    const twin = await savedTwinOf(transaction, recipes, input, now);
    if (twin !== null) throw refuseOwnRecipe('alreadySaved', { recipeId: twin });
    // Inside the transaction, so two members adding the 300th at once can't both get through.
    const held = await transaction.get(recipes.where('source', '==', OWN_SOURCE).count());
    if (held.data().count >= MAX_OWN_RECIPES) throw refuseOwnRecipe('recipeLimitReached');
  }
  const content = { ...ownRecipeContent(input), updatedAt: FieldValue.serverTimestamp() };
  if (existing.exists) {
    transaction.update(ref, content);
  } else {
    transaction.create(ref, {
      ...content,
      addedBy: memberId,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  if (meal.exists && meal.get('householdRecipeId') === input.recipeId) {
    transaction.update(mealRef, { name: input.name, nameKey: normalisedName(input.name) });
  }
  return !existing.exists;
}

async function savedTwinOf(
  transaction: Transaction,
  recipes: CollectionReference,
  input: SaveHouseholdRecipeInput,
  now: Date,
): Promise<string | null> {
  const own = recipes.where('source', '==', OWN_SOURCE);
  if (input.sourceUrl !== null) {
    const found = await Promise.all([
      transaction.get(own.where('sourceKey', '==', pageLinkKey(input.sourceUrl)).limit(1)),
      transaction.get(own.where('sourceUrl', '==', input.sourceUrl).limit(1)),
    ]);
    return found.flatMap(({ docs }) => docs)[0]?.id ?? null;
  }
  const since = now.getTime() - REPEAT_WINDOW_MS;
  const named = await transaction.get(own.where('nameKey', '==', normalisedName(input.name)));
  const recent = named.docs.find((doc) => {
    const createdAt: unknown = doc.get('createdAt');
    return createdAt instanceof Timestamp && createdAt.toMillis() >= since;
  });
  return recent?.id ?? null;
}

/** Removes every photo object of the recipe that [kept] does not name, never failing. */
export async function tidyRecipePhotos(
  objects: ObjectStore,
  householdId: string,
  recipeId: string,
  kept: readonly string[],
): Promise<void> {
  try {
    const stored = await objects.list(recipePhotoPrefix(householdId, recipeId), TIDY_LOOKUP);
    const stray = stored.map(({ name }) => name).filter((name) => !kept.includes(name));
    if (stray.length > 0) await objects.deleteObjects(stray);
  } catch (error) {
    // The recipe is saved, so this costs only stray files, which the next save removes.
    logger.warn('household recipe photos not tidied', {
      householdId,
      error: error instanceof Error ? error.name : 'unknown',
    });
  }
}
