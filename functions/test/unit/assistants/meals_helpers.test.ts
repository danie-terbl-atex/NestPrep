import { HttpsError } from 'firebase-functions/v2/https';
import { describe, expect, it } from 'vitest';

import {
  newOwnRecipeId,
  newRecipePhotoId,
  ownRecipeIdOf,
} from '../../../src/assistants/mcp/tools/meals/own_recipe_ids';
import { groceryQuantityOf } from '../../../src/assistants/mcp/tools/meals/recipe_groceries';
import {
  foundRecipe,
  recipeLinkOf,
  recipeMatches,
  storedRecipe,
  throwAsAssistantRefusal,
} from '../../../src/assistants/mcp/tools/meals/recipe_documents';
import { AssistantRefusal } from '../../../src/assistants/principal';
import { OWN_RECIPE_ID, RECIPE_PHOTO_ID } from '../../../src/recipes/own_recipe';
import { refuseOwnRecipe } from '../../../src/recipes/errors';

/**
 * The pure parts of the meal tools (assistants ADR-0007): ids made as the
 * app makes them, which ids name a readable recipe, the grocery list's words
 * for an amount (`GroceryQuantity` and `GroceryPlanCopy` in the app), search
 * matching, and the shared recipe body's refusals in the assistant's terms.
 */

function thrown(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return null;
}

describe('ids', () => {
  it('are made as own_recipe_ids.dart makes them, and pass the server’s own checks', () => {
    for (let index = 0; index < 20; index++) {
      expect(newOwnRecipeId()).toMatch(OWN_RECIPE_ID);
      expect(newRecipePhotoId()).toMatch(/^[0-9a-f]{20}$/);
      expect(newRecipePhotoId()).toMatch(RECIPE_PHOTO_ID);
    }
  });

  it('a recipe the household may change is own; the rest say why not', () => {
    expect(ownRecipeIdOf('own-0123456789abcdef0123')).toBe('own-0123456789abcdef0123');
    expect(thrown(() => ownRecipeIdOf('own-xyz'))).toMatchObject({ kind: 'notFound' });
    for (const id of ['bobotie', 'ai-0123456789abcdef0123']) {
      expect(thrown(() => ownRecipeIdOf(id))).toMatchObject({
        kind: 'forbidden',
        reason: 'notOwnRecipe',
      });
    }
  });

  it('an ai- lunch recipe is never a readable link; own and catalogue are', () => {
    expect(recipeLinkOf('ai-0123456789abcdef0123')).toBeNull();
    expect(recipeLinkOf('own-0123456789abcdef0123')).toEqual({
      id: 'own-0123456789abcdef0123',
      household: true,
    });
    expect(recipeLinkOf('cape-malay-bobotie')).toEqual({
      id: 'cape-malay-bobotie',
      household: false,
    });
    expect(recipeLinkOf('Not An Id')).toBeNull();
  });
});

describe('a recipe is readable only as its kind allows', () => {
  const recipe = { name: 'Bobotie', servings: 4, ingredients: [], steps: ['Bake.'] };

  it('an own link needs source own, a catalogue link a published recipe', () => {
    const own = { id: 'own-0123456789abcdef0123', household: true };
    const catalogue = { id: 'bobotie', household: false };
    expect(foundRecipe(own, { ...recipe, source: 'own' })?.kind).toBe('own');
    expect(foundRecipe(own, { ...recipe, source: 'ai' })).toBeNull();
    expect(foundRecipe(catalogue, { ...recipe, status: 'published' })?.kind).toBe('catalogue');
    expect(foundRecipe(catalogue, { ...recipe, status: 'retired' })).toBeNull();
    expect(foundRecipe(catalogue, undefined)).toBeNull();
  });
});

describe("the grocery list's words for a recipe line", () => {
  const cases: [number | null, string | null, string | null][] = [
    [450, 'g', '450 g'],
    [42, 'g', '50 g'],
    [1260, 'g', '1.3 kg'],
    [1, 'kg', '1 kg'],
    [0.25, 'l', '250 ml'],
    [1.5, 'l', '1.5 l'],
    [3, null, '×3'],
    [0.5, null, '×1'],
    [1, 'tin', '1 tin'],
    [1.5, 'tin', '2 tins'],
    [2, 'loaf', '2 loaves'],
    [3, 'bunch', '3 bunches'],
    [2, 'tbsp', null],
    [1, 'cup', null],
    [null, 'g', null],
  ];
  for (const [amount, unit, words] of cases) {
    it(`${String(amount)} ${String(unit)} → ${String(words)}`, () => {
      expect(groceryQuantityOf({ name: 'x', amount, unit })).toBe(words);
    });
  }
});

describe('search matching', () => {
  const recipe = storedRecipe.parse({
    name: 'Butternut soup',
    summary: 'Velvety and warming',
    ingredients: [{ name: 'Coconut milk', quantity: 400, unit: 'ml' }],
    steps: ['Simmer.'],
  });

  it('needs every word, from the name, the summary or an ingredient, in any case', () => {
    expect(recipeMatches(recipe, 'butternut')).toBe(true);
    expect(recipeMatches(recipe, 'COCONUT  soup')).toBe(true);
    expect(recipeMatches(recipe, 'warming butternut')).toBe(true);
    expect(recipeMatches(recipe, 'butternut chicken')).toBe(false);
    expect(recipeMatches(recipe, '')).toBe(true);
  });
});

describe('the shared recipe body’s refusals', () => {
  it('become refusals the assistant can explain', () => {
    const cases: [Parameters<typeof refuseOwnRecipe>[0], string][] = [
      ['recipeLimitReached', 'conflict'],
      ['notOwnRecipe', 'forbidden'],
      ['sourceLinkNotPublic', 'badRequest'],
    ];
    for (const [reason, kind] of cases) {
      expect(thrown(() => throwAsAssistantRefusal(refuseOwnRecipe(reason)))).toMatchObject({
        kind,
        reason,
      });
    }
  });

  it('and anything else goes on as it came', () => {
    const other = new HttpsError('internal', 'boom');
    expect(() => throwAsAssistantRefusal(other)).toThrow(other);
    expect(() => throwAsAssistantRefusal(new Error('x'))).toThrow('x');
    expect(() => throwAsAssistantRefusal(refuseOwnRecipe('alreadySaved'))).toThrow(
      AssistantRefusal,
    );
  });
});
