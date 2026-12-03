import { Timestamp } from 'firebase-admin/firestore';
import sharp from 'sharp';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { AssistantScope } from '../../src/assistants/assistant_scopes';
import { GROCERY_ITEM_KEYS } from '../../src/assistants/mcp/grocery_documents';
import { listed } from '../../src/assistants/mcp/tool';
import { addRecipePhotoTool } from '../../src/assistants/mcp/tools/meals/add_recipe_photo';
import { addRecipeToGroceryList } from '../../src/assistants/mcp/tools/meals/add_recipe_to_grocery_list';
import { clearMealSlot } from '../../src/assistants/mcp/tools/meals/clear_meal_slot';
import { deleteRecipeTool } from '../../src/assistants/mcp/tools/meals/delete_recipe';
import { getMealPlan } from '../../src/assistants/mcp/tools/meals/get_meal_plan';
import { getRecipe } from '../../src/assistants/mcp/tools/meals/get_recipe';
import { listMeals } from '../../src/assistants/mcp/tools/meals/list_meals';
import {
  MEAL_LINE_KEYS,
  PLAIN_MEAL_KEYS,
} from '../../src/assistants/mcp/tools/meals/meal_documents';
import { planMeal } from '../../src/assistants/mcp/tools/meals/plan_meal';
import { saveRecipeTool } from '../../src/assistants/mcp/tools/meals/save_recipe';
import { searchRecipes } from '../../src/assistants/mcp/tools/meals/search_recipes';
import { ASSISTANT_SCOPES } from '../../src/assistants/assistant_scopes';
import { OWN_RECIPE_ID } from '../../src/recipes/own_recipe';
import {
  HOUSEHOLD,
  NOW,
  OTHER_HOUSEHOLD,
  PAT,
  SAM,
  acceptingOnly,
  bearer,
  exchange,
  givenTheOakStreetNest,
  modern,
  principalFor,
  rpc,
} from './assistants_mcp_fixture';
import {
  AI_ID,
  CATALOGUE_ID,
  ELM_MEAL,
  ELM_RECIPE,
  FakeObjects,
  OWN_COVER,
  OWN_ID,
  OWN_RECIPE,
  RETIRED_ID,
  SPAGHETTI,
  WEEK,
  aJpeg,
  givenRecipesAndMeals,
  home,
  refusingFetch,
  servingImage,
} from './assistants_mcp_meals_fixture';
import { adminDb, clearFirestore } from './emulator_harness';

/**
 * The recipe and meal-plan tools against a real Firestore (assistants
 * ADR-0007; recipes ADR-0002, ADR-0007; meal-planning ADR-0001, ADR-0002):
 * the documents the app writes, the shared recipe body's own refusals, every
 * id re-checked against this household, and an activity line in the write's
 * own transaction. Storage and the internet are fakes.
 */

const sam = principalFor(SAM);
const pat = principalFor(PAT);
const without = (...scopes: AssistantScope[]): AssistantScope[] =>
  ASSISTANT_SCOPES.filter((scope) => !scopes.includes(scope));

let objects: FakeObjects;
const saveRecipe = (): ReturnType<typeof saveRecipeTool> => saveRecipeTool(() => objects);
const deleteRecipe = (): ReturnType<typeof deleteRecipeTool> => deleteRecipeTool(() => objects);

async function activity(): Promise<{ tool: string; kind: string; id: string; memberId: string }[]> {
  const lines = await home().collection('assistantActivity').get();
  return lines.docs
    .map((doc) => ({
      tool: String(doc.get('tool')),
      kind: String(doc.get('target.kind')),
      id: String(doc.get('target.id')),
      memberId: String(doc.get('memberId')),
    }))
    .sort((a, b) => {
      const left = [a.tool, a.kind, a.id];
      const right = [b.tool, b.kind, b.id];
      const at = left.findIndex((part, index) => part !== right[index]);
      if (at === -1) return 0;
      return (left[at] ?? '') < (right[at] ?? '') ? -1 : 1;
    });
}

async function data(path: string): Promise<Record<string, unknown> | undefined> {
  return (
    await home()
      .collection(path.split('/')[0] ?? '')
      .doc(path.split('/')[1] ?? '')
      .get()
  ).data();
}

const TOKEN = 'npa_meals';

async function callThroughHandler(
  name: string,
  args: Record<string, unknown>,
  scopes: readonly AssistantScope[] = ASSISTANT_SCOPES,
): Promise<{
  status: number;
  headers: Readonly<Record<string, string>>;
  result: Record<string, unknown> | undefined;
}> {
  const call = modern('tools/call', { name, arguments: args });
  const reply = await exchange(acceptingOnly(TOKEN, principalFor(SAM, scopes)), {
    body: call.body,
    headers: { ...call.headers, ...bearer(TOKEN) },
  });
  return {
    status: reply.status,
    headers: reply.headers,
    result: reply.body === '' ? undefined : rpc(reply).result,
  };
}

beforeEach(async () => {
  await clearFirestore();
  await givenTheOakStreetNest();
  await givenRecipesAndMeals();
  objects = new FakeObjects(OWN_COVER);
});

describe('search_recipes', () => {
  it("lists the household's own and the published catalogue, never ai-, retired or another home's", async () => {
    const answer = await searchRecipes.run(adminDb(), sam, searchRecipes.input.parse({}), NOW);
    expect(answer.recipes.map((recipe) => [recipe.id, recipe.kind])).toEqual([
      [OWN_ID, 'own'],
      [CATALOGUE_ID, 'catalogue'],
    ]);
    expect(answer.recipes[1]).toMatchObject({ allergens: ['milk', 'egg'], minutes: 65 });
    expect(answer.more).toBe(false);
  });

  it('matches every word in the name, summary or ingredients, and narrows by meal and kind', async () => {
    const find = async (args: Record<string, unknown>): Promise<string[]> =>
      (await searchRecipes.run(adminDb(), sam, searchRecipes.input.parse(args), NOW)).recipes.map(
        (recipe) => recipe.id,
      );
    expect(await find({ query: 'coconut' })).toEqual([OWN_ID]);
    expect(await find({ query: 'MINCE custard' })).toEqual([CATALOGUE_ID]);
    expect(await find({ query: 'mince butternut' })).toEqual([]);
    expect(await find({ context: 'lunch' })).toEqual([OWN_ID]);
    expect(await find({ kind: 'catalogue' })).toEqual([CATALOGUE_ID]);
    expect(await find({ limit: 1 })).toEqual([OWN_ID]);
  });

  it('answers through the MCP handler with structuredContent', async () => {
    const reply = await callThroughHandler('search_recipes', { query: 'bobotie' });
    expect(reply.status).toBe(200);
    expect(reply.result?.['structuredContent']).toMatchObject({
      recipes: [{ id: CATALOGUE_ID, kind: 'catalogue' }],
    });
  });

  it('needs meals:read', async () => {
    await expect(
      listed(searchRecipes).call(adminDb(), principalFor(SAM, without('meals:read')), {}, NOW),
    ).rejects.toMatchObject({ kind: 'insufficientScope', scope: 'meals:read' });
  });
});

describe('get_recipe', () => {
  it("scales a meal recipe to the household's usual number by default, as the app does", async () => {
    const { recipe } = await getRecipe.run(adminDb(), sam, { recipe_id: OWN_ID }, NOW);
    expect(recipe).toMatchObject({
      id: OWN_ID,
      kind: 'own',
      editable: true,
      servings: 2,
      people: 4,
      source_url: OWN_RECIPE.sourceUrl,
      has_photo: true,
    });
    expect(
      recipe.ingredients.map((line) => [line.name, line.quantity, line.amount_for_people]),
    ).toEqual([
      ['Butternut', 1, '2 kg'],
      ['Coconut milk', 1, '2 tins'],
      ['Salt', 1, '2 tsp'],
      ['Onions', 2, '4'],
    ]);
  });

  it('scales a catalogue recipe for the people asked, read only', async () => {
    const { recipe } = await getRecipe.run(
      adminDb(),
      sam,
      { recipe_id: CATALOGUE_ID, people: 2 },
      NOW,
    );
    expect(recipe).toMatchObject({
      kind: 'catalogue',
      editable: false,
      people: 2,
      allergens: ['milk', 'egg'],
    });
    expect(recipe.ingredients[0]?.amount_for_people).toBe('250 g');
  });

  it('finds no ai- recipe, retired recipe, unknown id or another household’s', async () => {
    for (const id of [AI_ID, RETIRED_ID, ELM_RECIPE, 'own-0000000000000000000a', 'nothing-here']) {
      await expect(getRecipe.run(adminDb(), sam, { recipe_id: id }, NOW), id).rejects.toMatchObject(
        {
          kind: 'notFound',
          reason: 'recipeNotFound',
        },
      );
    }
  });
});

const NEW_RECIPE = {
  name: 'Peanut noodles',
  summary: 'Quick weeknight noodles.',
  contexts: ['dinner'],
  ingredients: [
    { name: 'Egg noodles', quantity: 250, unit: 'g' },
    { name: 'Peanut butter', quantity: 3, unit: 'tbsp' },
    { name: 'Spring onions', quantity: 1, unit: 'bunch', note: 'sliced' },
  ],
  steps: ['Cook the noodles.', 'Toss with the sauce and a splash of soy sauce.'],
  servings: 4,
  prep_minutes: 10,
  cook_minutes: 10,
  source_url: 'https://www.recipes.example.com/peanut-noodles?utm_source=x',
  source_name: 'Example Kitchen',
};

describe('save_recipe', () => {
  it('an update keeps the photos as stored and removes no file another call is saving', async () => {
    const inFlight = `households/${HOUSEHOLD}/recipePhotos/${OWN_ID}/0123456789abcdef0123-card.jpg`;
    objects = new FakeObjects([...OWN_COVER, inFlight]);
    const before = await data(`recipes/${OWN_ID}`);
    await saveRecipe().run(
      adminDb(),
      sam,
      saveRecipe().input.parse({ recipe_id: OWN_ID, servings: 6 }),
      NOW,
    );
    const after = await data(`recipes/${OWN_ID}`);
    expect(after?.['servings']).toBe(6);
    expect(after?.['photo']).toEqual(before?.['photo']);
    expect(after?.['gallery']).toEqual(before?.['gallery']);
    expect([...objects.objects.keys()].sort()).toEqual([...OWN_COVER, inFlight].sort());
  });

  it('saves a new own recipe in the shape the callable writes, the allergens worked out here', async () => {
    const answer = await saveRecipe().run(
      adminDb(),
      sam,
      saveRecipe().input.parse(NEW_RECIPE),
      NOW,
    );
    expect(answer).toMatchObject({ created: true, already_saved: false, name: 'Peanut noodles' });
    expect(answer.recipe_id).toMatch(OWN_RECIPE_ID);
    expect(answer.allergens).toEqual(['peanut', 'milk', 'egg', 'soy']);
    const stored = (await data(`recipes/${answer.recipe_id}`)) ?? {};
    expect(Object.keys(stored).sort()).toEqual([...Object.keys(OWN_RECIPE)].sort());
    expect(stored).toMatchObject({
      source: 'own',
      nameKey: 'peanut noodles',
      placement: { dinner: 'main' },
      origin: 'link',
      sourceKey: 'https://recipes.example.com/peanut-noodles',
      addedBy: SAM.member,
      photo: null,
      gallery: [],
      allergens: ['peanut', 'milk', 'egg', 'soy'],
    });
    expect(stored['createdAt']).toBeInstanceOf(Timestamp);
    expect(await activity()).toEqual([
      { tool: 'save_recipe', kind: 'recipe', id: answer.recipe_id, memberId: SAM.member },
    ]);
  });

  it('answers a recipe already saved from the same link with its id, and saves nothing', async () => {
    const answer = await saveRecipe().run(
      adminDb(),
      sam,
      saveRecipe().input.parse({
        ...NEW_RECIPE,
        source_url: 'https://recipes.example.com/butternut-soup/',
      }),
      NOW,
    );
    expect(answer).toEqual({
      recipe_id: OWN_ID,
      name: 'Peanut noodles',
      created: false,
      already_saved: true,
      allergens: [],
    });
    expect((await home().collection('recipes').get()).size).toBe(2);
    expect(await activity()).toEqual([]);
  });

  it('changes only the fields sent, keeps who added it and its photo, and renames its meal', async () => {
    const answer = await saveRecipe().run(
      adminDb(),
      pat,
      saveRecipe().input.parse({
        recipe_id: OWN_ID,
        name: 'Butternut & coconut soup',
        contexts: ['dinner'],
      }),
      NOW,
    );
    expect(answer).toMatchObject({ recipe_id: OWN_ID, created: false, already_saved: false });
    const stored = (await data(`recipes/${OWN_ID}`)) ?? {};
    expect(stored).toMatchObject({
      name: 'Butternut & coconut soup',
      contexts: ['dinner'],
      placement: { dinner: 'main' },
      ingredients: OWN_RECIPE.ingredients,
      steps: OWN_RECIPE.steps,
      photo: OWN_RECIPE.photo,
      addedBy: PAT.member,
      sourceName: 'Example Kitchen',
    });
    expect(await data(`meals/recipe-${OWN_ID}`)).toMatchObject({
      name: 'Butternut & coconut soup',
      nameKey: 'butternut & coconut soup',
      addedBy: SAM.member,
      householdRecipeId: OWN_ID,
    });
    expect([...objects.objects.keys()].sort()).toEqual([...OWN_COVER].sort());
  });

  it("refuses NestPrep's own recipes, ai- recipes and another household's", async () => {
    for (const id of [AI_ID, CATALOGUE_ID]) {
      await expect(
        saveRecipe().run(
          adminDb(),
          sam,
          saveRecipe().input.parse({ recipe_id: id, name: 'Mine now' }),
          NOW,
        ),
      ).rejects.toMatchObject({ kind: 'forbidden', reason: 'notOwnRecipe' });
    }
    await expect(
      saveRecipe().run(
        adminDb(),
        sam,
        saveRecipe().input.parse({ recipe_id: ELM_RECIPE, name: 'Mine now' }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'recipeNotFound' });
    expect((await data(`recipes/${AI_ID}`))?.['name']).toBe('Lunch wrap');
    expect(
      (
        await adminDb()
          .collection('households')
          .doc(OTHER_HOUSEHOLD)
          .collection('recipes')
          .doc(ELM_RECIPE)
          .get()
      ).get('name'),
    ).toBe('Elm pie');
  });

  it('refuses a new recipe missing what it needs, a placement that is not its meals, and a private link', async () => {
    await expect(
      saveRecipe().run(adminDb(), sam, saveRecipe().input.parse({ name: 'Toast' }), NOW),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'recipeIncomplete' });
    await expect(
      saveRecipe().run(
        adminDb(),
        sam,
        saveRecipe().input.parse({ ...NEW_RECIPE, placement: { lunch: 'main' } }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'recipeInvalid' });
    await expect(
      saveRecipe().run(
        adminDb(),
        sam,
        saveRecipe().input.parse({ ...NEW_RECIPE, source_url: 'http://192.168.1.1/recipe' }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'sourceLinkNotPublic' });
    expect(
      saveRecipe().input.safeParse({
        ...NEW_RECIPE,
        ingredients: [{ name: 'Flour', quantity: 8, unit: 'oz' }],
      }).success,
    ).toBe(false);
    expect((await home().collection('recipes').get()).size).toBe(2);
  });

  it('refuses the 301st own recipe', async () => {
    const batch = adminDb().batch();
    for (let index = 0; index < 299; index++) {
      batch.set(
        home()
          .collection('recipes')
          .doc(`own-${String(index).padStart(20, '0')}`),
        {
          source: 'own',
          name: `Dish ${String(index)}`,
          nameKey: `dish ${String(index)}`,
        },
      );
    }
    await batch.commit();
    await expect(
      saveRecipe().run(adminDb(), sam, saveRecipe().input.parse(NEW_RECIPE), NOW),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'recipeLimitReached' });
  });

  it('is refused with household recipes switched off, and without meals:write', async () => {
    await adminDb()
      .collection('appConfig')
      .doc('flags')
      .set({ householdRecipes: false }, { merge: true });
    await expect(
      saveRecipe().run(adminDb(), sam, saveRecipe().input.parse(NEW_RECIPE), NOW),
    ).rejects.toMatchObject({ kind: 'forbidden', reason: 'householdRecipesOff' });
    await expect(
      listed(saveRecipe()).call(adminDb(), principalFor(SAM, ['meals:read']), NEW_RECIPE, NOW),
    ).rejects.toMatchObject({ kind: 'insufficientScope', scope: 'meals:write' });
  });
});

describe('add_recipe_photo', () => {
  const IMAGE = 'https://cdn.example.com/soup.jpg';

  it('leaves a photo another call is still saving, and the cover in place, when adding to the gallery', async () => {
    const inFlight = `households/${HOUSEHOLD}/recipePhotos/${OWN_ID}/0123456789abcdef0123-hero.jpg`;
    objects = new FakeObjects([...OWN_COVER, inFlight]);
    const tool = addRecipePhotoTool({
      objects: () => objects,
      fetchImage: servingImage(await aJpeg()),
    });
    await tool.run(
      adminDb(),
      sam,
      tool.input.parse({ recipe_id: OWN_ID, image_url: IMAGE, as: 'gallery', credit: '  ' }),
      NOW,
    );
    expect([...objects.objects.keys()]).toEqual(expect.arrayContaining([...OWN_COVER, inFlight]));
    const gallery = z
      .array(z.object({ credit: z.string().nullable() }))
      .parse((await data(`recipes/${OWN_ID}`))?.['gallery']);
    expect(gallery[0]?.credit).not.toBe('');
  });

  it('replaces the cover with the app’s two JPEGs, stamped with the member’s uid, and tidies the old one', async () => {
    const asked: string[] = [];
    const tool = addRecipePhotoTool({
      objects: () => objects,
      fetchImage: servingImage(await aJpeg(), asked),
    });
    const answer = await tool.run(
      adminDb(),
      sam,
      tool.input.parse({ recipe_id: OWN_ID, image_url: IMAGE }),
      NOW,
    );
    expect(asked).toEqual([IMAGE]);
    expect(answer).toMatchObject({
      recipe_id: OWN_ID,
      saved_as: 'cover',
      replaced_cover: true,
      gallery_count: 0,
    });
    const prefix = `households/${HOUSEHOLD}/recipePhotos/${OWN_ID}/${answer.photo_id}`;
    expect([...objects.objects.keys()].sort()).toEqual([
      `${prefix}-card.jpg`,
      `${prefix}-hero.jpg`,
    ]);
    for (const [path, edge] of [
      [`${prefix}-hero.jpg`, 1200],
      [`${prefix}-card.jpg`, 640],
    ] as const) {
      const stored = objects.objects.get(path);
      expect(stored?.contentType).toBe('image/jpeg');
      expect(stored?.metadata).toEqual({ uploadedByUid: SAM.uid });
      expect(stored?.bytes.length).toBeLessThanOrEqual(2 * 1024 * 1024);
      expect((await sharp(stored?.bytes).metadata()).width).toBe(edge);
    }
    expect((await data(`recipes/${OWN_ID}`))?.['photo']).toEqual({
      card: `${prefix}-card.jpg`,
      hero: `${prefix}-hero.jpg`,
      credit: 'Example Kitchen',
      sourceUrl: OWN_RECIPE.sourceUrl,
    });
    expect(await activity()).toEqual([
      { tool: 'add_recipe_photo', kind: 'recipe', id: OWN_ID, memberId: SAM.member },
    ]);
  });

  it('adds one more to the gallery, keeping the cover, credited as asked', async () => {
    const tool = addRecipePhotoTool({
      objects: () => objects,
      fetchImage: servingImage(await aJpeg(600, 900)),
    });
    const answer = await tool.run(
      adminDb(),
      sam,
      tool.input.parse({ recipe_id: OWN_ID, image_url: IMAGE, as: 'gallery', credit: 'A. Cook' }),
      NOW,
    );
    expect(answer).toMatchObject({ saved_as: 'gallery', replaced_cover: false, gallery_count: 1 });
    const stored = (await data(`recipes/${OWN_ID}`)) ?? {};
    expect(stored['photo']).toEqual(OWN_RECIPE.photo);
    expect(stored['gallery']).toEqual([expect.objectContaining({ credit: 'A. Cook' })]);
    expect(objects.objects.size).toBe(4);
  });

  it('refuses a gallery picture with no cover or no room, before fetching anything', async () => {
    const asked: string[] = [];
    const tool = addRecipePhotoTool({
      objects: () => objects,
      fetchImage: servingImage(await aJpeg(), asked),
    });
    await home()
      .collection('recipes')
      .doc(OWN_ID)
      .update({ gallery: Array(5).fill(OWN_RECIPE.photo) });
    await expect(
      tool.run(
        adminDb(),
        sam,
        tool.input.parse({ recipe_id: OWN_ID, image_url: IMAGE, as: 'gallery' }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'galleryFull' });
    await home().collection('recipes').doc(OWN_ID).update({ photo: null, gallery: [] });
    await expect(
      tool.run(
        adminDb(),
        sam,
        tool.input.parse({ recipe_id: OWN_ID, image_url: IMAGE, as: 'gallery' }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'conflict', reason: 'galleryNeedsCover' });
    expect(asked).toEqual([]);
  });

  it('refuses a link that is not public https, and a fetch that fails, writing nothing', async () => {
    const asked: string[] = [];
    const tool = addRecipePhotoTool({
      objects: () => objects,
      fetchImage: servingImage(await aJpeg(), asked),
    });
    for (const url of [
      'http://cdn.example.com/a.jpg',
      'https://10.0.0.1/a.jpg',
      'https://intranet/a.jpg',
      'ftp://x.com/a.jpg',
    ]) {
      await expect(
        tool.run(adminDb(), sam, tool.input.parse({ recipe_id: OWN_ID, image_url: url }), NOW),
        url,
      ).rejects.toMatchObject({ kind: 'badRequest', reason: 'imageUnavailable' });
    }
    expect(asked).toEqual([]);
    const failing = addRecipePhotoTool({
      objects: () => objects,
      fetchImage: refusingFetch('status 404'),
    });
    await expect(
      failing.run(
        adminDb(),
        sam,
        failing.input.parse({ recipe_id: OWN_ID, image_url: IMAGE }),
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'imageUnavailable' });
    expect([...objects.objects.keys()].sort()).toEqual([...OWN_COVER].sort());
  });

  it('refuses bytes that are not a picture, and takes its files back if Storage half fails', async () => {
    const html = addRecipePhotoTool({
      objects: () => objects,
      fetchImage: servingImage(Buffer.from('<!doctype html><title>soup</title>')),
    });
    await expect(
      html.run(adminDb(), sam, html.input.parse({ recipe_id: OWN_ID, image_url: IMAGE }), NOW),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'notAnImage' });
    objects.failSaves = true;
    const tool = addRecipePhotoTool({
      objects: () => objects,
      fetchImage: servingImage(await aJpeg()),
    });
    await expect(
      tool.run(adminDb(), sam, tool.input.parse({ recipe_id: OWN_ID, image_url: IMAGE }), NOW),
    ).rejects.toThrow('storage down');
    expect((await data(`recipes/${OWN_ID}`))?.['photo']).toEqual(OWN_RECIPE.photo);
  });

  it("refuses NestPrep's recipes, ai- recipes and another household's", async () => {
    const tool = addRecipePhotoTool({
      objects: () => objects,
      fetchImage: servingImage(await aJpeg()),
    });
    for (const id of [AI_ID, CATALOGUE_ID]) {
      await expect(
        tool.run(adminDb(), sam, tool.input.parse({ recipe_id: id, image_url: IMAGE }), NOW),
      ).rejects.toMatchObject({ kind: 'forbidden', reason: 'notOwnRecipe' });
    }
    await expect(
      tool.run(adminDb(), sam, tool.input.parse({ recipe_id: ELM_RECIPE, image_url: IMAGE }), NOW),
    ).rejects.toMatchObject({ kind: 'notFound' });
  });
});

describe('delete_recipe', () => {
  it('removes an own recipe and its photos, leaving its meal plain and planned', async () => {
    const answer = await deleteRecipe().run(adminDb(), sam, { recipe_id: OWN_ID }, NOW);
    expect(answer).toEqual({ deleted: true, recipe_id: OWN_ID, meal_kept: true });
    expect(await data(`recipes/${OWN_ID}`)).toBeUndefined();
    const meal = (await data(`meals/recipe-${OWN_ID}`)) ?? {};
    expect(meal['name']).toBe('Butternut soup');
    expect(meal).not.toHaveProperty('householdRecipeId');
    expect((await data(`mealPlans/${WEEK}`))?.['slots']).toMatchObject({
      '4_dinner': `recipe-${OWN_ID}`,
    });
    expect(objects.objects.size).toBe(0);
    expect(await activity()).toEqual([
      { tool: 'delete_recipe', kind: 'recipe', id: OWN_ID, memberId: SAM.member },
    ]);
    await expect(
      deleteRecipe().run(adminDb(), sam, { recipe_id: OWN_ID }, NOW),
    ).rejects.toMatchObject({
      kind: 'notFound',
    });
  });

  it("refuses NestPrep's recipes, ai- recipes and another household's, leaving them", async () => {
    for (const id of [AI_ID, CATALOGUE_ID]) {
      await expect(
        deleteRecipe().run(adminDb(), sam, { recipe_id: id }, NOW),
      ).rejects.toMatchObject({
        kind: 'forbidden',
        reason: 'notOwnRecipe',
      });
    }
    await expect(
      deleteRecipe().run(adminDb(), sam, { recipe_id: ELM_RECIPE }, NOW),
    ).rejects.toMatchObject({
      kind: 'notFound',
    });
    expect(await data(`recipes/${AI_ID}`)).toBeDefined();
    expect(
      (
        await adminDb()
          .collection('households')
          .doc(OTHER_HOUSEHOLD)
          .collection('recipes')
          .doc(ELM_RECIPE)
          .get()
      ).exists,
    ).toBe(true);
    expect(await activity()).toEqual([]);
  });
});

describe('list_meals', () => {
  it('lists the library by name with each meal’s recipe, never another household’s', async () => {
    const answer = await listMeals.run(adminDb(), sam, listMeals.input.parse({}), NOW);
    expect(answer.meals).toEqual([
      { id: `recipe-${OWN_ID}`, name: 'Butternut soup', recipe_id: OWN_ID, recipe_kind: 'own' },
      { id: SPAGHETTI, name: 'Spaghetti', recipe_id: null, recipe_kind: null },
    ]);
    expect(answer.meals.map((meal) => meal.id)).not.toContain(ELM_MEAL);
  });

  it('filters by name and returns ingredients when asked', async () => {
    const answer = await listMeals.run(
      adminDb(),
      sam,
      listMeals.input.parse({ query: 'SPAG', include_ingredients: true }),
      NOW,
    );
    expect(answer.meals).toEqual([
      {
        id: SPAGHETTI,
        name: 'Spaghetti',
        recipe_id: null,
        recipe_kind: null,
        ingredients: [{ name: 'Pasta', amount: 500, unit: 'g' }],
      },
    ]);
  });
});

describe('get_meal_plan', () => {
  it("returns this week on the household's clock, empty slots as null", async () => {
    const answer = await getMealPlan.run(adminDb(), sam, {}, NOW);
    expect(answer.week_start).toBe(WEEK);
    expect(answer.days).toHaveLength(7);
    expect(answer.days[0]).toMatchObject({
      date: WEEK,
      weekday: 'Monday',
      breakfast: null,
      dinner: { id: SPAGHETTI, name: 'Spaghetti' },
    });
    expect(answer.days[3]?.dinner).toEqual({
      id: `recipe-${OWN_ID}`,
      name: 'Butternut soup',
      recipe_id: OWN_ID,
      recipe_kind: 'own',
    });
    expect(answer.days[4]?.lunch).toBeNull();
  });

  it('returns any other week, by any day in it', async () => {
    const answer = await getMealPlan.run(adminDb(), sam, { date: '2026-11-05' }, NOW);
    expect(answer.week_start).toBe('2026-11-02');
    expect(answer.days.every((day) => day.dinner === null)).toBe(true);
  });
});

describe('plan_meal', () => {
  it('adds a typed name to the library as the app does and fills only that slot', async () => {
    const answer = await planMeal.run(
      adminDb(),
      sam,
      { date: '2026-10-30', slot: 'dinner', meal_name: 'Takeaway' },
      NOW,
    );
    expect(answer).toMatchObject({ week_start: WEEK, meal_created: true, replaced: null });
    const meal = (await data(`meals/${answer.meal.id}`)) ?? {};
    expect(Object.keys(meal).sort()).toEqual([...PLAIN_MEAL_KEYS].sort());
    expect(meal).toMatchObject({
      name: 'Takeaway',
      nameKey: 'takeaway',
      addedBy: SAM.member,
      ingredients: [],
    });
    expect((await data(`mealPlans/${WEEK}`))?.['slots']).toEqual({
      '1_dinner': SPAGHETTI,
      '4_dinner': `recipe-${OWN_ID}`,
      '5_lunch': '',
      '5_dinner': answer.meal.id,
    });
    expect(await activity()).toEqual([
      { tool: 'plan_meal', kind: 'meal', id: answer.meal.id, memberId: SAM.member },
      { tool: 'plan_meal', kind: 'mealPlan', id: WEEK, memberId: SAM.member },
    ]);
  });

  it('reuses a name the library already has', async () => {
    const answer = await planMeal.run(
      adminDb(),
      sam,
      { date: '2026-10-31', slot: 'lunch', meal_name: '  SPAGHETTI ' },
      NOW,
    );
    expect(answer).toMatchObject({ meal: { id: SPAGHETTI }, meal_created: false });
    expect((await home().collection('meals').get()).size).toBe(2);
  });

  it('makes a catalogue recipe its meal, scaled to the family, linked once', async () => {
    const answer = await planMeal.run(
      adminDb(),
      pat,
      { date: '2026-11-03', slot: 'dinner', recipe_id: CATALOGUE_ID },
      NOW,
    );
    expect(answer).toMatchObject({
      week_start: '2026-11-02',
      meal: { id: `recipe-${CATALOGUE_ID}`, recipe_id: CATALOGUE_ID, recipe_kind: 'catalogue' },
      meal_created: true,
    });
    const meal = (await data(`meals/recipe-${CATALOGUE_ID}`)) ?? {};
    expect(Object.keys(meal).sort()).toEqual([...PLAIN_MEAL_KEYS, 'recipeId'].sort());
    expect(meal['addedBy']).toBe(PAT.member);
    expect(meal['ingredients']).toEqual([
      { name: 'Beef mince', amount: 500, unit: 'g' },
      { name: 'Eggs', amount: 2, unit: null },
      { name: 'Milk', amount: 250, unit: 'ml' },
    ]);
    for (const line of meal['ingredients'] as Record<string, unknown>[]) {
      expect(Object.keys(line).sort()).toEqual([...MEAL_LINE_KEYS].sort());
    }
    expect((await data('mealPlans/2026-11-02'))?.['slots']).toEqual({
      '2_dinner': `recipe-${CATALOGUE_ID}`,
    });
  });

  it('plans an own recipe whose meal exists by refreshing only its ingredients', async () => {
    await planMeal.run(
      adminDb(),
      pat,
      { date: '2026-10-27', slot: 'lunch', recipe_id: OWN_ID },
      NOW,
    );
    expect(await data(`meals/recipe-${OWN_ID}`)).toMatchObject({
      name: 'Butternut soup',
      addedBy: SAM.member,
      householdRecipeId: OWN_ID,
      ingredients: [
        { name: 'Butternut', amount: 2, unit: 'kg' },
        { name: 'Coconut milk', amount: 2, unit: 'tin' },
        { name: 'Salt', amount: 2, unit: 'tsp' },
        { name: 'Onions', amount: 4, unit: null },
      ],
    });
  });

  it('says what an overwritten slot held', async () => {
    const answer = await planMeal.run(
      adminDb(),
      sam,
      { date: WEEK, slot: 'dinner', recipe_id: OWN_ID },
      NOW,
    );
    expect(answer.replaced).toEqual({
      id: SPAGHETTI,
      name: 'Spaghetti',
      recipe_id: null,
      recipe_kind: null,
    });
    expect(
      ((await data(`mealPlans/${WEEK}`))?.['slots'] as Record<string, string>)['1_dinner'],
    ).toBe(`recipe-${OWN_ID}`);
  });

  it('refuses another household’s meal, an unreadable recipe, a wrong count of choices and a far date', async () => {
    await expect(
      planMeal.run(adminDb(), sam, { date: '2026-10-30', slot: 'dinner', meal_id: ELM_MEAL }, NOW),
    ).rejects.toMatchObject({ kind: 'notFound', reason: 'mealNotFound' });
    for (const id of [AI_ID, RETIRED_ID, ELM_RECIPE]) {
      await expect(
        planMeal.run(adminDb(), sam, { date: '2026-10-30', slot: 'dinner', recipe_id: id }, NOW),
        id,
      ).rejects.toMatchObject({ kind: 'notFound', reason: 'recipeNotFound' });
    }
    await expect(
      planMeal.run(adminDb(), sam, { date: '2026-10-30', slot: 'dinner' }, NOW),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'oneMealNeeded' });
    await expect(
      planMeal.run(
        adminDb(),
        sam,
        { date: '2026-10-30', slot: 'dinner', meal_id: SPAGHETTI, meal_name: 'Takeaway' },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'badRequest', reason: 'oneMealNeeded' });
    for (const date of ['2025-01-01', '2028-01-01']) {
      await expect(
        planMeal.run(adminDb(), sam, { date, slot: 'dinner', meal_id: SPAGHETTI }, NOW),
      ).rejects.toMatchObject({ kind: 'badRequest', reason: 'dateOutOfReach' });
    }
    expect(
      planMeal.input.safeParse({ date: '2026-02-30', slot: 'dinner', meal_id: SPAGHETTI }).success,
    ).toBe(false);
    expect(
      planMeal.input.safeParse({ date: '2026-10-30', slot: 'snack', meal_id: SPAGHETTI }).success,
    ).toBe(false);
    expect(await activity()).toEqual([]);
  });

  it('answers through the MCP handler, and needs meals:write', async () => {
    const reply = await callThroughHandler('plan_meal', {
      date: '2026-10-31',
      slot: 'breakfast',
      meal_name: 'Pancakes',
    });
    expect(reply.result?.['structuredContent']).toMatchObject({
      meal: { name: 'Pancakes' },
      meal_created: true,
    });
    const refused = await callThroughHandler(
      'plan_meal',
      { date: '2026-10-31', slot: 'breakfast', meal_name: 'Pancakes' },
      without('meals:write'),
    );
    expect(refused.status).toBe(403);
    expect(refused.headers['www-authenticate']).toContain('scope="meals:write"');
  });
});

describe('clear_meal_slot', () => {
  it('removes that one key and says what was there; the meal stays', async () => {
    const answer = await clearMealSlot.run(
      adminDb(),
      sam,
      { date: '2026-10-29', slot: 'dinner' },
      NOW,
    );
    expect(answer).toEqual({
      cleared: true,
      was: {
        id: `recipe-${OWN_ID}`,
        name: 'Butternut soup',
        recipe_id: OWN_ID,
        recipe_kind: 'own',
      },
    });
    expect((await data(`mealPlans/${WEEK}`))?.['slots']).toEqual({
      '1_dinner': SPAGHETTI,
      '5_lunch': '',
    });
    expect(await data(`meals/recipe-${OWN_ID}`)).toBeDefined();
    expect(await activity()).toEqual([
      { tool: 'clear_meal_slot', kind: 'mealPlan', id: WEEK, memberId: SAM.member },
    ]);
  });

  it('leaves an empty slot, or a week never planned, as it is', async () => {
    for (const [date, slot] of [
      ['2026-10-30', 'lunch'],
      ['2026-10-26', 'breakfast'],
      ['2026-12-01', 'dinner'],
    ] as const) {
      expect(await clearMealSlot.run(adminDb(), sam, { date, slot }, NOW)).toEqual({
        cleared: false,
        was: null,
      });
    }
    expect(await data('mealPlans/2026-11-30')).toBeUndefined();
    expect(await activity()).toEqual([]);
  });
});

describe('add_recipe_to_grocery_list', () => {
  it('adds the scaled lines as typed items in the list’s words, through the v1 writer', async () => {
    const answer = await addRecipeToGroceryList.run(adminDb(), sam, { recipe_id: OWN_ID }, NOW);
    expect(answer.people).toBe(4);
    expect(answer.added.map((item) => [item.name, item.quantity])).toEqual([
      ['Butternut', '2 kg'],
      ['Coconut milk', '2 tins'],
      ['Salt', null],
      ['Onions', '×4'],
    ]);
    const stored =
      (
        await home()
          .collection('groceryItems')
          .doc(answer.added[0]?.id ?? '')
          .get()
      ).data() ?? {};
    expect(Object.keys(stored).sort()).toEqual([...GROCERY_ITEM_KEYS, 'addedVia'].sort());
    expect(stored).toMatchObject({ addedBy: SAM.member, addedVia: 'claude', sourceKey: null });
    const lines = await activity();
    expect(lines).toHaveLength(4);
    expect(new Set(lines.map((line) => `${line.tool}/${line.kind}`))).toEqual(
      new Set(['add_recipe_to_grocery_list/groceryItem']),
    );
  });

  it('skips what is still waiting on the list, but not what was bought', async () => {
    const items = home().collection('groceryItems');
    const typed = {
      quantity: null,
      addedBy: PAT.member,
      addedAt: Timestamp.now(),
      sourceKey: null,
      sourceWeek: null,
      sourceNote: null,
    };
    await items.doc('salt').set({ ...typed, name: 'salt ', boughtAt: null, boughtBy: null });
    await items
      .doc('onions')
      .set({ ...typed, name: 'Onions', boughtAt: Timestamp.now(), boughtBy: PAT.member });
    const answer = await addRecipeToGroceryList.run(
      adminDb(),
      sam,
      { recipe_id: CATALOGUE_ID, people: 8 },
      NOW,
    );
    expect(answer.added.map((item) => [item.name, item.quantity])).toEqual([
      ['Beef mince', '1 kg'],
      ['Eggs', '×4'],
      ['Milk', '500 ml'],
    ]);
    const again = await addRecipeToGroceryList.run(adminDb(), sam, { recipe_id: OWN_ID }, NOW);
    expect(again.already_on_list.map((entry) => [entry.requested, entry.item.id])).toEqual([
      ['Salt', 'salt'],
    ]);
    expect(again.added.map((item) => item.name)).toContain('Onions');
  });

  it('needs meals:read and lists:write, each named when missing', async () => {
    await expect(
      listed(addRecipeToGroceryList).call(
        adminDb(),
        principalFor(SAM, without('lists:write')),
        { recipe_id: OWN_ID },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'insufficientScope', scope: 'lists:write' });
    await expect(
      listed(addRecipeToGroceryList).call(
        adminDb(),
        principalFor(SAM, without('meals:read')),
        { recipe_id: OWN_ID },
        NOW,
      ),
    ).rejects.toMatchObject({ kind: 'insufficientScope', scope: 'meals:read' });
    const reply = await callThroughHandler(
      'add_recipe_to_grocery_list',
      { recipe_id: OWN_ID },
      without('lists:write'),
    );
    expect(reply.status).toBe(403);
    expect(reply.headers['www-authenticate']).toContain('scope="lists:write"');
    expect((await home().collection('groceryItems').get()).size).toBe(0);
  });

  it('finds no ai- recipe or another household’s', async () => {
    for (const id of [AI_ID, ELM_RECIPE]) {
      await expect(
        addRecipeToGroceryList.run(adminDb(), sam, { recipe_id: id }, NOW),
      ).rejects.toMatchObject({
        kind: 'notFound',
      });
    }
  });
});
