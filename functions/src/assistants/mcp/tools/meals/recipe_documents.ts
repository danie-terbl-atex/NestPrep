import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { z } from 'zod';

import { type FrameRecipeLink } from '../../../../frames/frame_day';
import { frameRecipeLink, recipeRef } from '../../../../frames/frame_recipes';
import { normalisedName } from '../../../../home_care/restock_decision';
import { HOUSEHOLD_RECIPES } from '../../../../recipes/household_recipe';
import { OWN_RECIPE_REFUSALS, type OwnRecipeRefusal } from '../../../../recipes/errors';
import { OWN_SOURCE } from '../../../../recipes/own_recipe';
import { RECIPES } from '../../../../recipes/recipe';
import { AssistantRefusal, type AssistantRefusalKind } from '../../../principal';

/**
 * The recipes an assistant may read (recipes ADR-0002, ADR-0003, ADR-0007;
 * assistants ADR-0007): the household's own (`source: 'own'`, the ones the
 * rules list under meals) and the published catalogue. `ai-` lunch recipes
 * are lunch's, read by id with lunch only, so they are never found here.
 */

export type RecipeKind = 'own' | 'catalogue';

/** As many as the app lists of each. */
export const OWN_RECIPE_READ_LIMIT = 300;
export const CATALOGUE_READ_LIMIT = 200;

const textOrNull = z
  .unknown()
  .optional()
  .transform((value) => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    return trimmed === '' ? null : trimmed;
  });

const strings = z
  .array(z.unknown())
  .catch([])
  .transform((values) => values.filter((value) => typeof value === 'string'));

const storedPhoto = z.object({ card: z.string(), hero: z.string() }).nullable().catch(null);

/** A recipe document of either kind, read leniently so one odd field never hides it. */
export const storedRecipe = z.object({
  name: z.string().trim().min(1),
  summary: textOrNull.transform((summary) => summary ?? ''),
  contexts: strings,
  placement: z.record(z.string(), z.string()).catch({}),
  allergens: strings,
  alsoContains: strings,
  dietTags: strings,
  ingredients: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        quantity: z.number().positive().nullable().catch(null),
        unit: textOrNull,
        note: textOrNull,
        group: textOrNull,
      }),
    )
    .catch([]),
  steps: strings,
  servings: z.number().int().min(1).max(24).catch(4),
  prepMinutes: z.number().int().min(0).catch(0),
  cookMinutes: z.number().int().min(0).catch(0),
  notes: textOrNull,
  origin: textOrNull,
  sourceUrl: textOrNull,
  sourceName: textOrNull,
  photo: storedPhoto,
  gallery: z.array(z.object({ card: z.string(), hero: z.string() })).catch([]),
});
export type StoredRecipe = z.infer<typeof storedRecipe>;

const ownMarker = z.object({ source: z.literal(OWN_SOURCE) });
const publishedMarker = z.object({ status: z.literal('published') });

export interface FoundRecipe {
  readonly link: FrameRecipeLink;
  readonly kind: RecipeKind;
  readonly recipe: StoredRecipe;
}

/** The link an id from search_recipes names, or null when it can name no readable recipe. */
export function recipeLinkOf(id: string): FrameRecipeLink | null {
  if (id.startsWith('ai-')) return null;
  return frameRecipeLink(id, id.startsWith('own-'));
}

export function kindOf(link: FrameRecipeLink): RecipeKind {
  return link.household ? 'own' : 'catalogue';
}

/** A readable recipe from its stored data, or null for anything an assistant may not see. */
export function foundRecipe(link: FrameRecipeLink, data: unknown): FoundRecipe | null {
  const marker = link.household ? ownMarker : publishedMarker;
  if (!marker.safeParse(data).success) return null;
  const recipe = storedRecipe.safeParse(data);
  return recipe.success ? { link, kind: kindOf(link), recipe: recipe.data } : null;
}

export async function readRecipe(
  store: Firestore,
  home: DocumentReference,
  link: FrameRecipeLink,
): Promise<FoundRecipe | null> {
  return foundRecipe(link, (await recipeRef(store, home, link).get()).data());
}

/** Every own recipe and every published catalogue recipe, as the app lists them. */
export async function readEveryRecipe(
  store: Firestore,
  home: DocumentReference,
): Promise<FoundRecipe[]> {
  const [own, catalogue] = await Promise.all([
    home
      .collection(HOUSEHOLD_RECIPES)
      .where('source', '==', OWN_SOURCE)
      .orderBy('name')
      .limit(OWN_RECIPE_READ_LIMIT)
      .get(),
    store
      .collection(RECIPES)
      .where('status', '==', 'published')
      .orderBy('name')
      .limit(CATALOGUE_READ_LIMIT)
      .get(),
  ]);
  return [
    ...own.docs.map((doc) => ({ id: doc.id, household: true, data: doc.data() })),
    ...catalogue.docs.map((doc) => ({ id: doc.id, household: false, data: doc.data() })),
  ].flatMap(({ id, household, data }) => {
    const link = frameRecipeLink(id, household);
    const found = link === null ? null : foundRecipe(link, data);
    return found === null ? [] : [found];
  });
}

/** Whether every word of [query] is in the recipe's name, summary or an ingredient. */
export function recipeMatches(recipe: StoredRecipe, query: string): boolean {
  const words = normalisedName(query)
    .split(' ')
    .filter((word) => word !== '');
  const haystack = normalisedName(
    [recipe.name, recipe.summary, ...recipe.ingredients.map(({ name }) => name)].join(' '),
  );
  return words.every((word) => haystack.includes(word));
}

export function notFoundRecipe(): AssistantRefusal {
  return new AssistantRefusal(
    'notFound',
    'recipeNotFound',
    'There is no recipe with that id in NestPrep. Use an id from search_recipes.',
  );
}

const REFUSALS: Record<OwnRecipeRefusal, readonly [AssistantRefusalKind, string]> = {
  householdRecipesOff: ['forbidden', 'Saving recipes is switched off in NestPrep right now.'],
  mealsNotShared: ['forbidden', 'You cannot change meals in this NestPrep household.'],
  recipeLimitReached: [
    'conflict',
    'This household already keeps as many recipes as NestPrep allows (300). Delete one first.',
  ],
  notOwnRecipe: [
    'forbidden',
    'That recipe is not one this household added, so it cannot be changed. NestPrep’s own recipes are read only.',
  ],
  recipePhotoMissing: [
    'conflict',
    'A photo this recipe names is missing in NestPrep. Ask the member to open the recipe in the app.',
  ],
  sourceLinkNotPublic: [
    'badRequest',
    'A link must be a public web page: http or https, a domain name, no port.',
  ],
  documentPageUnreadable: ['badRequest', 'A page of that PDF could not be read.'],
  alreadySaved: ['conflict', 'This household already has that recipe in NestPrep.'],
};

const refusalDetails = z.object({ reason: z.string(), recipeId: z.string().optional() });

function isOwnRecipeRefusal(reason: string): reason is OwnRecipeRefusal {
  return Object.hasOwn(OWN_RECIPE_REFUSALS, reason);
}

/** An own-recipe refusal's reason and the recipe it names, or null for any other error. */
export function ownRecipeRefusalOf(
  error: unknown,
): { reason: OwnRecipeRefusal; recipeId: string | null } | null {
  if (!(error instanceof HttpsError)) return null;
  const details = refusalDetails.safeParse(error.details);
  if (!details.success || !isOwnRecipeRefusal(details.data.reason)) return null;
  return { reason: details.data.reason, recipeId: details.data.recipeId ?? null };
}

/** Throws the shared recipe body's refusal in the assistant's terms; anything else as it came. */
export function throwAsAssistantRefusal(error: unknown): never {
  const refusal = ownRecipeRefusalOf(error);
  if (refusal === null) throw error;
  const [kind, message] = REFUSALS[refusal.reason];
  throw new AssistantRefusal(kind, refusal.reason, message);
}
