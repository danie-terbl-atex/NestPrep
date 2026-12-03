import { z } from 'zod';

import { readFamilySize } from '../../../../frames/frame_reads';
import { householdRef } from '../../../../household/documents';
import { recipeMealLines } from '../../../../recipes/recipe_meal_lines';
import {
  MAX_PEOPLE,
  MIN_PEOPLE,
  recipeScale,
  startingPeopleFor,
} from '../../../../recipes/recipe_scale';
import { requireAccess } from '../../../assistant_access';
import { consumeWriteAllowance } from '../../activity_log';
import { toolGroceryItem } from '../../grocery_documents';
import type { AssistantTool } from '../../tool';
import { GROCERY_BATCH_LIMIT, documentId } from '../../validators';
import { addTypedGroceryItems } from '../groceries';
import { groceryQuantityOf } from './recipe_groceries';
import { notFoundRecipe, readRecipe, recipeLinkOf } from './recipe_documents';

const input = z.strictObject({
  recipe_id: documentId.describe('The recipe, from search_recipes.'),
  people: z
    .number()
    .int()
    .min(MIN_PEOPLE)
    .max(MAX_PEOPLE)
    .optional()
    .describe(
      "How many people to buy for. Leave out for the household's usual number, as the app does.",
    ),
});

const output = z.object({
  recipe_id: z.string(),
  people: z.number(),
  added: z.array(toolGroceryItem),
  already_on_list: z.array(z.object({ requested: z.string(), item: toolGroceryItem })),
});

/**
 * `add_recipe_to_grocery_list` (assistants ADR-0007; recipes ADR-0005): what
 * the app's *Add to grocer* does for a line the shop found nothing for — the
 * recipe's lines scaled as a planned meal's are (`recipeMealLines`), each by
 * name with the list's words for how much, skipping a name still waiting on
 * the list — through `add_grocery_items`' own writer.
 */
export const addRecipeToGroceryList: AssistantTool<typeof input, typeof output> = {
  name: 'add_recipe_to_grocery_list',
  title: 'Add a recipe to the grocery list',
  description:
    'Puts a NestPrep recipe\'s ingredients on the household\'s shared grocery list, as the member this connection belongs to: each ingredient by name with an amount scaled for people (default: the household\'s usual number) in the words the list uses ("500 g", "2 tins"; spoons and cups get no amount). Anything already on the list and not yet bought is not added twice; the answer says what was added and what was already there. Needs both meals:read and lists:write. Ask the member first what they already have, and use add_grocery_items instead for just a few of the lines.',
  scope: 'meals:read',
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, args, now) => {
    await requireAccess(store, principal, 'meals:read', now);
    const access = await requireAccess(store, principal, 'lists:write', now);
    const link = recipeLinkOf(args.recipe_id);
    if (link === null) throw notFoundRecipe();
    const home = householdRef(store, principal.householdId);
    const found = await readRecipe(store, home, link);
    if (found === null) throw notFoundRecipe();
    const { recipe } = found;
    const people =
      args.people ??
      startingPeopleFor(recipe.contexts, recipe.servings, await readFamilySize(home));
    const scale = recipeScale(people, recipe.servings);
    const items = recipeMealLines(recipe.ingredients, scale)
      .filter((line) => line.name !== '')
      .slice(0, GROCERY_BATCH_LIMIT)
      .map((line) => {
        const quantity = groceryQuantityOf(line);
        return quantity === null ? { name: line.name } : { name: line.name, quantity };
      });
    await consumeWriteAllowance(store, principal, now);
    const result = await addTypedGroceryItems(
      store,
      principal,
      access.memberId,
      items,
      'add_recipe_to_grocery_list',
      now,
    );
    return { recipe_id: link.id, people: scale.people, ...result };
  },
};
