import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  MEAL_INGREDIENT_UPDATE_KEYS,
  MEAL_LINE_KEYS,
  MEAL_LINK_KEYS,
  MEAL_PLAN_KEYS,
  PLAIN_MEAL_KEYS,
} from '../../../src/assistants/mcp/tools/meals/meal_documents';
import { frameRecipeMeal } from '../../../src/frames/frame_recipes';
import { ownRecipeContent, saveHouseholdRecipeInput } from '../../../src/recipes/own_recipe';

/**
 * What the meal tools write is read by Dart and judged by the rules
 * (assistants ADR-0005, ADR-0007), so the keys are a contract between three
 * languages, read here from the generated Dart converters and the rules
 * partials: a meal and a week as the app stores them, the one update planning
 * a recipe again makes, and the only keys `add_recipe_photo` moves on a
 * recipe nobody but Functions writes.
 */

const REPO = join(__dirname, '..', '..', '..', '..');

function read(path: string): string {
  return readFileSync(join(REPO, path), 'utf8');
}

function dartStoredKeys(path: string, type: string): string[] {
  const source = read(path);
  const body = new RegExp(`_\\$${type}ToJson\\([^)]*\\)\\s*=>([\\s\\S]*?)\\n\\s*};`).exec(source);
  if (body?.[1] === undefined) throw new Error(`could not find _$${type}ToJson in ${path}`);
  return [...body[1].matchAll(/'([^']+)':/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

function listsAfter(path: string, anchor: string, call: 'hasOnly' | 'onlyChanged'): string[][] {
  const source = read(path);
  const from = source.indexOf(anchor);
  if (from < 0) throw new Error(`no ${anchor} in ${path}`);
  const end = source.indexOf('\n}', from);
  return [
    ...source.slice(from, end).matchAll(new RegExp(`${call}\\(\\s*\\[([^\\]]*)\\]`, 'g')),
  ].map((list) =>
    [...(list[1] ?? '').matchAll(/'([^']+)'/g)].flatMap((match) =>
      match[1] === undefined ? [] : [match[1]],
    ),
  );
}

const MEAL_DART = 'app/lib/features/meal_planning/model/meal.g.dart';
const LINE_DART = 'app/lib/features/meal_planning/model/meal_ingredient.g.dart';
const PLAN_DART = 'app/lib/features/meal_planning/model/week_plan.g.dart';
const MEAL_RULES = 'rules/firestore/household/meal_planning.rules';
const RECIPE_RULES = 'rules/firestore/household/household_recipes.rules';

const sorted = (keys: readonly string[]): string[] => [...keys].sort();

describe('the meal an assistant writes is the one Dart stores and the rules accept', () => {
  const dart = dartStoredKeys(MEAL_DART, 'Meal');
  const [create = []] = listsAfter(MEAL_RULES, 'match /meals/', 'hasOnly');

  it('can read the generated converter and the create list', () => {
    expect(dart).toContain('nameKey');
    expect(create).toContain('nameKey');
  });

  it('a typed meal plus either link is every key Meal.toJson writes', () => {
    expect(sorted([...PLAIN_MEAL_KEYS, ...MEAL_LINK_KEYS])).toEqual(sorted(dart));
  });

  it("and the rules' create list is the same keys, so the app may write what the assistant did", () => {
    expect(sorted([...PLAIN_MEAL_KEYS, ...MEAL_LINK_KEYS])).toEqual(sorted(create));
  });

  it('the links are the two Dart leaves out when null, which is how a typed meal is written', () => {
    for (const key of MEAL_LINK_KEYS) expect(read(MEAL_DART)).toContain(`'${key}': ?`);
  });

  it('a recipe’s meal carries exactly one link, the one its kind names, besides createdAt', () => {
    const recipe = {
      name: ' Bobotie ',
      summary: '',
      servings: 4,
      prepMinutes: 20,
      cookMinutes: 40,
      ingredients: [{ name: 'Mince', quantity: 500, unit: 'g', note: null, group: null }],
      steps: ['Bake.'],
      photo: null,
      contexts: ['dinner'],
      difficulty: null,
      prepNote: null,
    };
    const own = frameRecipeMeal(
      { id: 'own-0123456789abcdef0123', household: true },
      recipe,
      'm-sam',
      4,
    );
    const catalogue = frameRecipeMeal({ id: 'bobotie', household: false }, recipe, 'm-sam', 4);
    expect(sorted([...Object.keys(own), 'createdAt'])).toEqual(
      sorted([...PLAIN_MEAL_KEYS, 'householdRecipeId']),
    );
    expect(sorted([...Object.keys(catalogue), 'createdAt'])).toEqual(
      sorted([...PLAIN_MEAL_KEYS, 'recipeId']),
    );
    expect(own.name).toBe('Bobotie');
    for (const line of own.ingredients)
      expect(sorted(Object.keys(line))).toEqual(sorted(MEAL_LINE_KEYS));
  });

  it('each line has the keys MealIngredient.toJson writes', () => {
    expect(sorted(MEAL_LINE_KEYS)).toEqual(sorted(dartStoredKeys(LINE_DART, 'MealIngredient')));
  });

  it("planning a recipe again moves only the rules' ingredients-only update, never a link", () => {
    const updates = listsAfter(MEAL_RULES, 'match /meals/', 'onlyChanged');
    expect(updates.map(sorted)).toContainEqual(sorted(MEAL_INGREDIENT_UPDATE_KEYS));
    for (const list of updates) for (const key of MEAL_LINK_KEYS) expect(list).not.toContain(key);
  });
});

describe('the week an assistant writes is the one Dart stores and the rules accept', () => {
  it('only slots, as WeekPlan.toJson writes and the rules allow', () => {
    expect(sorted(MEAL_PLAN_KEYS)).toEqual(sorted(dartStoredKeys(PLAN_DART, 'WeekPlan')));
    expect(listsAfter(MEAL_RULES, 'match /mealPlans/', 'hasOnly')).toEqual([[...MEAL_PLAN_KEYS]]);
  });

  it('the rules still cap a week at the 21 slots the tools count to', () => {
    expect(read(MEAL_RULES)).toContain('request.resource.data.slots.size() <= 21');
  });
});

describe('a recipe is written by Functions alone', () => {
  it('the rules still refuse every client write, so no app edit can be refused by a key', () => {
    expect(read(RECIPE_RULES)).toMatch(
      /match \/recipes\/\{recipeId\} \{[\s\S]*allow write: if false;/,
    );
  });

  it('add_recipe_photo moves only photo, gallery and updatedAt, keys the save itself writes', () => {
    const content = ownRecipeContent(
      saveHouseholdRecipeInput.parse({
        householdId: 'h1',
        recipeId: 'own-0123456789abcdef0123',
        name: 'Bobotie',
        summary: '',
        contexts: ['dinner'],
        placement: { dinner: 'main' },
        ingredients: [{ name: 'Mince', quantity: 500, unit: 'g', note: null, group: null }],
        steps: ['Bake.'],
        servings: 4,
        prepMinutes: 20,
        cookMinutes: 40,
        notes: null,
        origin: 'typed',
        sourceUrl: null,
        sourceName: null,
        alsoContains: [],
        photo: null,
        gallery: [],
      }),
    );
    for (const key of ['photo', 'gallery']) expect(Object.keys(content)).toContain(key);
    expect(read('functions/src/recipes/save_household_recipe.ts')).toContain(
      'updatedAt: FieldValue.serverTimestamp()',
    );
  });
});
