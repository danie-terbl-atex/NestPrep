import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import sharp from 'sharp';

import type { ImageFetch } from '../../src/assistants/mcp/tools/meals/add_recipe_photo';
import { FetchRefused } from '../../src/shared/guarded_fetch';
import type { ObjectStore, StoredObject } from '../../src/shared/storage';
import { HOUSEHOLD, OTHER_HOUSEHOLD, PAT, SAM } from './assistants_mcp_fixture';
import { adminDb } from './emulator_harness';

/**
 * Recipes and the meal plan in the Oak Street household (assistants
 * ADR-0007), on top of the shared fixture: one own recipe with a cover, a
 * published and a retired catalogue recipe, an `ai-` lunch recipe nobody may
 * touch here, a meal library with a typed meal and a recipe's meal, a week
 * with two slots filled, and the Elm household's own recipe and meal. Storage
 * and the internet are fakes, because no Storage emulator may be started
 * beside the dev suite (the build brief).
 */

export const OWN_ID = 'own-0123456789abcdef0123';
export const OWN_PHOTO = 'aaaaaaaaaaaaaaaaaaaa';
export const ELM_RECIPE = 'own-ffffffffffffffffffff';
export const AI_ID = 'ai-0123456789abcdef0123';
export const CATALOGUE_ID = 'cape-malay-bobotie';
export const RETIRED_ID = 'old-stew';
export const SPAGHETTI = 'meal-spaghetti';
export const ELM_MEAL = 'meal-elm';
export const WEEK = '2026-10-26';

export const home = (): DocumentReference => adminDb().collection('households').doc(HOUSEHOLD);

const prefix = `households/${HOUSEHOLD}/recipePhotos/${OWN_ID}/`;

export const OWN_RECIPE = {
  name: 'Butternut soup',
  nameKey: 'butternut soup',
  summary: 'Velvety, with coconut milk.',
  source: 'own',
  contexts: ['lunch', 'dinner'],
  placement: { lunch: 'main', dinner: 'main' },
  allergens: [],
  alsoContains: [],
  dietTags: [],
  kcalPerServing: null,
  ingredients: [
    { name: 'Butternut', quantity: 1, unit: 'kg', note: 'peeled', group: null },
    { name: 'Coconut milk', quantity: 1, unit: 'tin', note: null, group: null },
    { name: 'Salt', quantity: 1, unit: 'tsp', note: null, group: null },
    { name: 'Onions', quantity: 2, unit: null, note: null, group: null },
  ],
  steps: ['Roast the butternut.', 'Blend with the coconut milk.'],
  servings: 2,
  prepMinutes: 15,
  cookMinutes: 40,
  notes: null,
  origin: 'link',
  sourceUrl: 'https://recipes.example.com/butternut-soup',
  sourceKey: 'https://recipes.example.com/butternut-soup',
  sourceName: 'Example Kitchen',
  photo: {
    card: `${prefix}${OWN_PHOTO}-card.jpg`,
    hero: `${prefix}${OWN_PHOTO}-hero.jpg`,
    credit: 'Example Kitchen',
    sourceUrl: 'https://recipes.example.com/butternut-soup',
  },
  gallery: [],
  addedBy: PAT.member,
  createdAt: Timestamp.fromDate(new Date('2026-10-01T08:00:00Z')),
  updatedAt: Timestamp.fromDate(new Date('2026-10-01T08:00:00Z')),
};

const CATALOGUE_RECIPE = {
  status: 'published',
  version: 1,
  name: 'Cape Malay bobotie',
  summary: 'Spiced mince under a savoury custard.',
  contexts: ['dinner'],
  placement: { dinner: 'main' },
  allergens: ['milk', 'egg'],
  dietTags: [],
  ingredients: [
    { name: 'Beef mince', quantity: 500, unit: 'g', note: null, group: null },
    { name: 'Eggs', quantity: 2, unit: null, note: null, group: null },
    { name: 'Milk', quantity: 250, unit: 'ml', note: null, group: null },
  ],
  steps: ['Brown the mince.', 'Bake under the custard.'],
  servings: 4,
  prepMinutes: 20,
  cookMinutes: 45,
  difficulty: 'easy',
  prepAhead: false,
  prepNote: null,
  photo: null,
};

export async function givenRecipesAndMeals(): Promise<void> {
  const store = adminDb();
  await store.collection('appConfig').doc('flags').set({ householdRecipes: true }, { merge: true });
  await home().collection('recipes').doc(OWN_ID).set(OWN_RECIPE);
  await home()
    .collection('recipes')
    .doc(AI_ID)
    .set({ ...OWN_RECIPE, source: 'ai', name: 'Lunch wrap', contexts: ['lunchBox'] });
  await store.collection('recipes').doc(CATALOGUE_ID).set(CATALOGUE_RECIPE);
  await store
    .collection('recipes')
    .doc(RETIRED_ID)
    .set({ ...CATALOGUE_RECIPE, name: 'Old stew', status: 'retired' });
  await home()
    .collection('meals')
    .doc(SPAGHETTI)
    .set({
      name: 'Spaghetti',
      nameKey: 'spaghetti',
      addedBy: PAT.member,
      createdAt: Timestamp.fromDate(new Date('2026-09-01T08:00:00Z')),
      ingredients: [{ name: 'Pasta', amount: 500, unit: 'g' }],
    });
  await home()
    .collection('meals')
    .doc(`recipe-${OWN_ID}`)
    .set({
      name: 'Butternut soup',
      nameKey: 'butternut soup',
      addedBy: SAM.member,
      createdAt: Timestamp.fromDate(new Date('2026-10-02T08:00:00Z')),
      ingredients: [],
      householdRecipeId: OWN_ID,
    });
  await home()
    .collection('mealPlans')
    .doc(WEEK)
    .set({ slots: { '1_dinner': SPAGHETTI, '4_dinner': `recipe-${OWN_ID}`, '5_lunch': '' } });

  const elm = store.collection('households').doc(OTHER_HOUSEHOLD);
  await elm
    .collection('recipes')
    .doc(ELM_RECIPE)
    .set({ ...OWN_RECIPE, name: 'Elm pie', nameKey: 'elm pie', photo: null });
  await elm.collection('meals').doc(ELM_MEAL).set({
    name: 'Elm stew',
    nameKey: 'elm stew',
    addedBy: 'm-stranger',
    createdAt: Timestamp.now(),
    ingredients: [],
  });
}

/** An in-memory bucket that records what was written to it and with what metadata. */
export class FakeObjects implements ObjectStore {
  readonly objects = new Map<
    string,
    { bytes: Buffer; contentType: string; metadata: Readonly<Record<string, string>> }
  >();
  failSaves = false;

  constructor(paths: readonly string[] = []) {
    for (const path of paths) {
      this.objects.set(path, { bytes: Buffer.alloc(1), contentType: 'image/jpeg', metadata: {} });
    }
  }

  deletePrefix(prefixToDelete: string): Promise<void> {
    for (const name of [...this.objects.keys()]) {
      if (name.startsWith(prefixToDelete)) this.objects.delete(name);
    }
    return Promise.resolve();
  }

  save(
    path: string,
    contents: string | Uint8Array,
    contentType: string,
    _cacheControl?: string,
    customMetadata: Readonly<Record<string, string>> = {},
  ): Promise<void> {
    if (this.failSaves) return Promise.reject(new Error('storage down'));
    this.objects.set(path, {
      bytes: Buffer.from(contents),
      contentType,
      metadata: { ...customMetadata },
    });
    return Promise.resolve();
  }

  read(path: string): Promise<Buffer | null> {
    return Promise.resolve(this.objects.get(path)?.bytes ?? null);
  }

  listCreatedBefore(): Promise<string[]> {
    return Promise.resolve([]);
  }

  deleteObjects(paths: readonly string[]): Promise<void> {
    for (const path of paths) this.objects.delete(path);
    return Promise.resolve();
  }

  list(prefixToList: string, limit: number): Promise<StoredObject[]> {
    return Promise.resolve(
      [...this.objects.entries()]
        .filter(([name]) => name.startsWith(prefixToList))
        .slice(0, limit)
        .map(([name, { bytes, contentType }]) => ({
          name,
          size: bytes.length,
          timeCreated: null,
          contentType,
        })),
    );
  }

  exists(path: string): Promise<boolean> {
    return Promise.resolve(this.objects.has(path));
  }
}

/** The own recipe's cover as it is stored, for a bucket that already holds it. */
export const OWN_COVER = [OWN_RECIPE.photo.card, OWN_RECIPE.photo.hero];

/** A fetch that serves [bytes] for any URL and records each one asked for. */
export function servingImage(bytes: Buffer, asked: string[] = []): ImageFetch {
  return (url) => {
    asked.push(url.href);
    return Promise.resolve(bytes);
  };
}

export function refusingFetch(reason: string): ImageFetch {
  return () => Promise.reject(new FetchRefused(reason));
}

export async function aJpeg(width = 1800, height = 1200): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 230, g: 140, b: 30 } } })
    .jpeg()
    .toBuffer();
}
