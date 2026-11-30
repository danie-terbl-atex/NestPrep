import { describe, expect, it } from 'vitest';

import { removePhotos } from '../../../src/recipes/delete_household_recipe';
import type { ObjectStore } from '../../../src/shared/storage';

const storeWith = (deletePrefix: ObjectStore['deletePrefix']): ObjectStore => ({
  deletePrefix,
  save: () => Promise.resolve(),
  read: () => Promise.resolve(null),
  listCreatedBefore: () => Promise.resolve([]),
  deleteObjects: () => Promise.resolve(),
  list: () => Promise.resolve([]),
  exists: () => Promise.resolve(false),
});

describe('removing a deleted recipe’s photos', () => {
  const recipeId = 'own-0123456789abcdef0123';

  it('removes everything under that recipe’s own prefix', async () => {
    const removed: string[] = [];
    await removePhotos(
      storeWith((prefix) => {
        removed.push(prefix);
        return Promise.resolve();
      }),
      'h1',
      recipeId,
    );
    expect(removed).toEqual([`households/h1/recipePhotos/${recipeId}/`]);
  });

  it('never fails the delete when Storage does, because the recipe is already gone', async () => {
    await expect(
      removePhotos(
        storeWith(() => Promise.reject(new Error('storage down'))),
        'h1',
        recipeId,
      ),
    ).resolves.toBeUndefined();
  });
});
