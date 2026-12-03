import { z } from 'zod';

import { deleteOwnRecipe } from '../../../../recipes/delete_household_recipe';
import { objectStore, type ObjectStore } from '../../../../shared/storage';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { documentId } from '../../validators';
import { ownRecipeIdOf } from './own_recipe_ids';
import { throwAsAssistantRefusal } from './recipe_documents';

const input = z.strictObject({
  recipe_id: documentId.describe("The household's own recipe, from search_recipes (kind own)."),
});

const output = z.object({
  deleted: z.literal(true),
  recipe_id: z.string(),
  meal_kept: z
    .boolean()
    .describe('A meal planned from it stays in the library and the plan, without the recipe.'),
});

/**
 * `delete_recipe` (assistants ADR-0007; recipes ADR-0007), built on the
 * Storage it is given so it is tested without the Storage emulator: the body
 * of `deleteHouseholdRecipe`, refusing anything not the household's own.
 */
export function deleteRecipeTool(
  objects: () => ObjectStore,
): AssistantTool<typeof input, typeof output> {
  const tool: AssistantTool<typeof input, typeof output> = {
    name: 'delete_recipe',
    title: 'Delete a recipe',
    description:
      "Deletes one of the NestPrep household's own saved recipes (kind own in search_recipes) and its photos, for everybody in the household. It cannot be undone, so confirm with the member first. A meal already planned from it stays in the meal library and the plan as a plain meal, without the recipe. NestPrep's catalogue recipes cannot be deleted.",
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
      const recipeId = ownRecipeIdOf(args.recipe_id);
      await consumeWriteAllowance(store, principal, now);
      const found = await deleteOwnRecipe(
        store,
        objects(),
        principal.householdId,
        recipeId,
        (transaction, outcome) => {
          if (!outcome.existed) return;
          recordActivity(
            transaction,
            store,
            { principal, memberId: access.memberId },
            'delete_recipe',
            [{ kind: 'recipe', id: recipeId }],
            now,
          );
        },
      ).catch(throwAsAssistantRefusal);
      if (!found.existed) {
        throw new AssistantRefusal(
          'notFound',
          'recipeNotFound',
          'There is no recipe with that id in NestPrep. Use an id from search_recipes.',
        );
      }
      return { deleted: true, recipe_id: recipeId, meal_kept: found.unlinkedMeal };
    },
  };
  return tool;
}

export const deleteRecipe = deleteRecipeTool(objectStore);
