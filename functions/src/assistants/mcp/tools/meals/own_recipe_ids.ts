import { randomBytes } from 'node:crypto';

import { OWN_RECIPE_ID } from '../../../../recipes/own_recipe';
import { AssistantRefusal } from '../../../principal';

/**
 * Ids as the app makes them (`own_recipe_ids.dart`): a recipe is `own-` and
 * 20 random hex digits, a photo 20 random hex digits.
 */
export function newOwnRecipeId(): string {
  return `own-${randomBytes(10).toString('hex')}`;
}

export function newRecipePhotoId(): string {
  return randomBytes(10).toString('hex');
}

/**
 * The id of a recipe this household may change, or a refusal that says why
 * not: NestPrep's catalogue and the `ai-` lunch recipes are read only.
 */
export function ownRecipeIdOf(id: string): string {
  if (OWN_RECIPE_ID.test(id)) return id;
  if (id.startsWith('own-')) {
    throw new AssistantRefusal(
      'notFound',
      'recipeNotFound',
      'There is no recipe with that id in NestPrep. Use an id from search_recipes.',
    );
  }
  throw new AssistantRefusal(
    'forbidden',
    'notOwnRecipe',
    'Only recipes this household saved itself (kind own) can be changed; NestPrep’s own recipes are read only.',
  );
}
