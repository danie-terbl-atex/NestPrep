import type { DocumentData, Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';

import { householdRef } from '../../../../household/documents';
import { ALLERGENS } from '../../../../plan_week/food_safety';
import { INGREDIENT_UNITS } from '../../../../plan_week/idea_recipe';
import { HOUSEHOLD_RECIPES } from '../../../../recipes/household_recipe';
import {
  OWN_RECIPE_CONTEXTS,
  OWN_RECIPE_LIMITS,
  OWN_RECIPE_ORIGINS,
  OWN_SOURCE,
  saveHouseholdRecipeInput,
  type SaveHouseholdRecipeInput,
} from '../../../../recipes/own_recipe';
import { COURSES } from '../../../../recipes/recipe';
import { saveOwnRecipe, updateOwnRecipe } from '../../../../recipes/save_household_recipe';
import { readFlag } from '../../../../shared/feature_flags';
import { PAGE_LINK_MAX } from '../../../../shared/page_link';
import { objectStore, type ObjectStore } from '../../../../shared/storage';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { documentId } from '../../validators';
import { newOwnRecipeId, ownRecipeIdOf } from './own_recipe_ids';
import { ownRecipeRefusalOf, throwAsAssistantRefusal } from './recipe_documents';

const L = OWN_RECIPE_LIMITS;
const minutes = z.number().int().min(0).max(L.minutes);
const course = z.enum(COURSES);
const PHOTO_FILE = /([A-Za-z0-9_-]{8,64})-card\.jpg$/;

const input = z.strictObject({
  recipe_id: documentId
    .optional()
    .describe(
      'Leave out to save a new recipe. To change one of the household’s own recipes, its id from search_recipes; only the fields sent change.',
    ),
  name: z.string().trim().min(1).max(L.name).optional().describe('The dish. Needed for a new one.'),
  summary: z.string().trim().max(L.summary).optional().describe('One or two sentences about it.'),
  contexts: z
    .array(z.enum(OWN_RECIPE_CONTEXTS))
    .min(1)
    .max(OWN_RECIPE_CONTEXTS.length)
    .optional()
    .describe('Which meals of the day it is for. Needed for a new one.'),
  placement: z
    .strictObject({ breakfast: course, lunch: course, dinner: course })
    .partial()
    .optional()
    .describe(
      'For each of its contexts, and only those: main, side, dessert or snack. Leave out for main.',
    ),
  ingredients: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(L.ingredientName).describe('"Butternut", "Olive oil".'),
        quantity: z
          .number()
          .positive()
          .max(L.quantity)
          .nullable()
          .describe('For the recipe’s servings; null for "to taste" or "a handful".'),
        unit: z
          .enum(INGREDIENT_UNITS)
          .nullable()
          .describe('Null for a plain count, like 3 onions. Convert anything else (oz, lb).'),
        note: z.string().trim().max(L.ingredientNote).nullable().optional(),
        group: z
          .string()
          .trim()
          .max(L.ingredientGroup)
          .nullable()
          .optional()
          .describe('A heading the line sits under: "For the sauce".'),
      }),
    )
    .min(1)
    .max(L.ingredients)
    .optional()
    .describe(`Up to ${String(L.ingredients)} lines. Needed for a new one.`),
  steps: z
    .array(z.string().trim().min(1).max(L.step))
    .min(1)
    .max(L.steps)
    .optional()
    .describe(`Up to ${String(L.steps)} steps. Needed for a new one.`),
  servings: z.number().int().min(1).max(L.servings).optional().describe('Needed for a new one.'),
  prep_minutes: minutes.optional(),
  cook_minutes: minutes.optional(),
  notes: z.string().trim().max(L.notes).nullable().optional(),
  origin: z
    .enum(OWN_RECIPE_ORIGINS)
    .optional()
    .describe(
      'Where you read it: typed (chat), link (a web page), photo (a picture of a page), document (a PDF). A new one defaults to link with a source_url, else typed.',
    ),
  source_url: z
    .string()
    .max(PAGE_LINK_MAX)
    .nullable()
    .optional()
    .describe('The public web page it came from.'),
  source_name: z
    .string()
    .trim()
    .max(L.sourceName)
    .nullable()
    .optional()
    .describe('Whose recipe it is: the site, cookbook or person.'),
  also_contains: z
    .array(z.enum(ALLERGENS))
    .max(ALLERGENS.length)
    .optional()
    .describe(
      'Allergens the recipe says it contains that its words do not name. NestPrep adds every allergen its words name itself.',
    ),
});

const output = z.object({
  recipe_id: z.string(),
  name: z.string(),
  created: z.boolean(),
  already_saved: z.boolean(),
  allergens: z.array(z.string()),
});

type Input = z.output<typeof input>;

/** The stored recipe in the shape its save takes, photos named by id again. */
function storedAsInput(data: DocumentData): Record<string, unknown> {
  const photoOf = (photo: unknown): unknown => {
    const parsed = z
      .object({ card: z.string(), credit: z.unknown(), sourceUrl: z.unknown() })
      .safeParse(photo);
    if (!parsed.success) return photo;
    return {
      photoId: PHOTO_FILE.exec(parsed.data.card)?.[1] ?? '',
      credit: parsed.data.credit ?? null,
      sourceUrl: parsed.data.sourceUrl ?? null,
    };
  };
  const gallery: unknown = data['gallery'];
  return {
    name: data['name'],
    summary: data['summary'],
    contexts: data['contexts'],
    placement: data['placement'],
    ingredients: data['ingredients'],
    steps: data['steps'],
    servings: data['servings'],
    prepMinutes: data['prepMinutes'],
    cookMinutes: data['cookMinutes'],
    notes: data['notes'] ?? null,
    origin: data['origin'],
    sourceUrl: data['sourceUrl'] ?? null,
    sourceName: data['sourceName'] ?? null,
    alsoContains: data['alsoContains'] ?? [],
    photo: data['photo'] === null || data['photo'] === undefined ? null : photoOf(data['photo']),
    gallery: Array.isArray(gallery) ? gallery.map(photoOf) : [],
  };
}

/** The fields the call sends, in the save's own names. */
function changesOf(args: Input, before: Record<string, unknown>): Record<string, unknown> {
  const contexts = args.contexts;
  const placementBefore = z.record(z.string(), z.string()).catch({}).parse(before['placement']);
  const placement =
    args.placement ??
    (contexts === undefined
      ? undefined
      : Object.fromEntries(
          contexts.map((context) => [context, placementBefore[context] ?? 'main']),
        ));
  const changes: Record<string, unknown> = {
    name: args.name,
    summary: args.summary,
    contexts,
    placement,
    ingredients: args.ingredients?.map((line) => ({
      name: line.name,
      quantity: line.quantity,
      unit: line.unit,
      note: line.note ?? null,
      group: line.group ?? null,
    })),
    steps: args.steps,
    servings: args.servings,
    prepMinutes: args.prep_minutes,
    cookMinutes: args.cook_minutes,
    notes: args.notes,
    origin: args.origin,
    sourceUrl: args.source_url,
    sourceName: args.source_name,
    alsoContains: args.also_contains,
  };
  return Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
}

function newRecipeDefaults(args: Input): Record<string, unknown> {
  const missing = (['name', 'contexts', 'ingredients', 'steps', 'servings'] as const).filter(
    (field) => args[field] === undefined,
  );
  if (missing.length > 0) {
    throw new AssistantRefusal(
      'badRequest',
      'recipeIncomplete',
      `A new recipe needs ${missing.join(', ')}.`,
    );
  }
  return {
    summary: '',
    prepMinutes: 0,
    cookMinutes: 0,
    notes: null,
    origin: args.source_url === undefined || args.source_url === null ? 'typed' : 'link',
    sourceUrl: null,
    sourceName: null,
    alsoContains: [],
    photo: null,
    gallery: [],
  };
}

function fromScratch(
  args: Input,
  householdId: string,
  recipeId: string,
): SaveHouseholdRecipeInput {
  const fresh = newRecipeDefaults(args);
  return parsedRecipe({ ...fresh, ...changesOf(args, fresh), householdId, recipeId });
}

function parsedRecipe(candidate: Record<string, unknown>): SaveHouseholdRecipeInput {
  const parsed = saveHouseholdRecipeInput.safeParse(candidate);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new AssistantRefusal(
    'badRequest',
    'recipeInvalid',
    `That recipe cannot be saved: ${issue?.path.join('.') ?? 'recipe'} — ${issue?.message ?? 'not valid'}.`,
  );
}

/**
 * `save_recipe` (assistants ADR-0007; recipes ADR-0002, ADR-0007), built on
 * the Storage it is given so it is tested without the Storage emulator: the
 * assistant has read the link, photo or PDF itself (assistants ADR-0004) and
 * sends the structured recipe; this runs `saveHouseholdRecipe`'s own body,
 * so the server alone works out the allergens, makes the id, keeps to the
 * 300 cap and finds a recipe already saved — answered with its id instead of
 * a second copy. An update changes only the fields sent; photos are
 * `add_recipe_photo`'s. Only `own` recipes are ever written.
 */
export function saveRecipeTool(
  objects: () => ObjectStore,
): AssistantTool<typeof input, typeof output> {
  const tool: AssistantTool<typeof input, typeof output> = {
    name: 'save_recipe',
    title: 'Save a recipe',
    description:
      "Saves a recipe to the NestPrep household's own recipes, from what you read yourself in a link, a photo of a page, a PDF or the chat: name, summary, contexts (breakfast, lunch, dinner), ingredients with quantity and a unit from the list (or null), steps, servings and minutes, plus origin, source_url and source_name. Write the recipe's own words; don't invent amounts. NestPrep works out the allergens from every word itself. If the household already has it (same link, or the same name in the last 15 minutes), nothing is saved and already_saved gives its recipe_id: offer to update that one instead. To change a saved recipe pass recipe_id and only what changes — that replaces those fields, so confirm with the member first. Add a picture with add_recipe_photo.",
    scope: 'meals:write',
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    input,
    output,
    run: async (store, principal, args, now) => {
      const access = await requireAccess(store, principal, 'meals:write', now);
      if (!(await readFlag(store, 'householdRecipes'))) {
        throw new AssistantRefusal(
          'forbidden',
          'householdRecipesOff',
          'Saving recipes is switched off in NestPrep right now.',
        );
      }
      const recipes = householdRef(store, principal.householdId).collection(HOUSEHOLD_RECIPES);
      const recipeId =
        args.recipe_id === undefined ? newOwnRecipeId() : ownRecipeIdOf(args.recipe_id);
      const rebase = (stored: DocumentData | undefined): SaveHouseholdRecipeInput => {
        if (stored === undefined) {
          throw new AssistantRefusal(
            'notFound',
            'recipeNotFound',
            'There is no recipe with that id in NestPrep. Use an id from search_recipes.',
          );
        }
        if (stored['source'] !== OWN_SOURCE) {
          throw new AssistantRefusal(
            'forbidden',
            'notOwnRecipe',
            'Only recipes this household saved itself can be changed.',
          );
        }
        const base = storedAsInput(stored);
        return parsedRecipe({
          ...base,
          ...changesOf(args, base),
          householdId: principal.householdId,
          recipeId,
        });
      };
      const recipe =
        args.recipe_id === undefined
          ? fromScratch(args, principal.householdId, recipeId)
          : rebase((await recipes.doc(recipeId).get()).data());
      await consumeWriteAllowance(store, principal, now);

      const logIt = (transaction: Transaction): void => {
        recordActivity(
          transaction,
          store,
          { principal, memberId: access.memberId },
          'save_recipe',
          [{ kind: 'recipe', id: recipeId }],
          now,
        );
      };
      try {
        const saved =
          args.recipe_id === undefined
            ? await saveOwnRecipe(store, objects(), recipe, access.memberId, now, logIt)
            : await updateOwnRecipe(
                store,
                principal.householdId,
                recipeId,
                access.memberId,
                now,
                rebase,
                logIt,
              );
        return {
          recipe_id: saved.id,
          name: recipe.name,
          created: saved.created,
          already_saved: false,
          allergens: [...saved.allergens],
        };
      } catch (error) {
        const refusal = ownRecipeRefusalOf(error);
        if (refusal?.reason === 'alreadySaved' && refusal.recipeId !== null) {
          return {
            recipe_id: refusal.recipeId,
            name: recipe.name,
            created: false,
            already_saved: true,
            allergens: [],
          };
        }
        throwAsAssistantRefusal(error);
      }
    },
  };
  return tool;
}

export const saveRecipe = saveRecipeTool(objectStore);
