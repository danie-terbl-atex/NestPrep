import { FieldValue, type DocumentReference } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { z } from 'zod';

import { householdRef } from '../../../../household/documents';
import { HOUSEHOLD_RECIPES } from '../../../../recipes/household_recipe';
import {
  OWN_RECIPE_LIMITS,
  OWN_SOURCE,
  ownRecipePhoto,
  type OwnRecipePhotoDocument,
} from '../../../../recipes/own_recipe';
import { readFlag } from '../../../../shared/feature_flags';
import { FetchRefused, guardedFetch } from '../../../../shared/guarded_fetch';
import { PAGE_LINK_MAX, pageLink } from '../../../../shared/page_link';
import { objectStore, type ObjectStore } from '../../../../shared/storage';
import { requireAccess } from '../../../assistant_access';
import { AssistantRefusal } from '../../../principal';
import { consumeWriteAllowance, recordActivity } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { documentId } from '../../validators';
import { newRecipePhotoId, ownRecipeIdOf } from './own_recipe_ids';
import { RecipePhotoRefused, cutRecipePhoto, type PhotoProblem } from './recipe_photo_cuts';

/** The picture's bytes, or a `FetchRefused` saying why there are none. */
export type ImageFetch = (url: URL) => Promise<Buffer>;

export const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const IMAGE_TIMEOUT_MS = 8_000;
export const IMAGE_MAX_REDIRECTS = 3;

/** What the cloud fetches a recipe site's picture with: public https pages only, every hop. */
export function recipeImageFetch(): ImageFetch {
  const fetch = guardedFetch({
    allowLocal: false,
    maxBytes: IMAGE_MAX_BYTES,
    timeoutMs: IMAGE_TIMEOUT_MS,
    accept: 'image/jpeg, image/png, image/webp, image/*;q=0.8',
    maxRedirects: IMAGE_MAX_REDIRECTS,
    allowUrl: (url) => url.protocol === 'https:' && pageLink(url.href) !== null,
  });
  return async (url) => (await fetch(url)).bytes;
}

export interface RecipePhotoDeps {
  readonly objects: () => ObjectStore;
  readonly fetchImage: ImageFetch;
}

const PHOTO_CACHE = 'private, max-age=31536000';

const PROBLEMS: Record<PhotoProblem, string> = {
  notAnImage: 'That link is not a JPEG, PNG or WebP picture.',
  tooManyPixels: 'That picture is too big to use (over 40 megapixels).',
  unreadable: 'That picture could not be read.',
  tooLarge: 'That picture could not be made small enough to keep.',
};

const photoShape = z.object({ card: z.string(), hero: z.string() });

const storedPhotos = z.object({
  source: z.literal(OWN_SOURCE),
  sourceUrl: z.string().nullable().catch(null),
  sourceName: z.string().nullable().catch(null),
  photo: photoShape.nullable().catch(null),
  gallery: z.array(z.looseObject(photoShape.shape)).catch([]),
});

const input = z.strictObject({
  recipe_id: documentId.describe("The household's own recipe, from search_recipes (kind own)."),
  image_url: z
    .string()
    .max(PAGE_LINK_MAX)
    .describe(
      'An https link to the picture itself (a JPEG, PNG or WebP on a public site), such as the recipe page’s main image.',
    ),
  as: z
    .enum(['cover', 'gallery'])
    .default('cover')
    .describe(
      `cover: the recipe's main picture, replacing any there; gallery: one more picture, up to ${String(OWN_RECIPE_LIMITS.gallery)}, once it has a cover.`,
    ),
  credit: z
    .string()
    .trim()
    .max(OWN_RECIPE_LIMITS.credit)
    .optional()
    .describe('Whose picture it is, shown under it. Leave out to credit the recipe’s source.'),
});

const output = z.object({
  recipe_id: z.string(),
  photo_id: z.string(),
  saved_as: z.enum(['cover', 'gallery']),
  replaced_cover: z.boolean(),
  gallery_count: z.number(),
});

function refusedImage(reason: string): AssistantRefusal {
  return new AssistantRefusal(
    'badRequest',
    'imageUnavailable',
    `NestPrep could not fetch that picture (${reason}). Give a public https link to the image file itself.`,
  );
}

/**
 * `add_recipe_photo` (assistants ADR-0007 D3; recipes ADR-0007), built on the
 * Storage and fetch it is given so it is tested without the Storage emulator
 * or the internet. A recipe site's picture is fetched through the SSRF guard
 * (public https pages only, every redirect checked again), cut into the app's
 * hero and card JPEGs, written as the household's private copy with the
 * member's uid stamped as the rules ask of a phone, and then named on the
 * recipe — the cover replaced, its old files tidied as the app's save does,
 * or one more in the gallery. The member's own photos never reach NestPrep
 * through an assistant (assistants ADR-0004).
 */
export function addRecipePhotoTool(
  deps: RecipePhotoDeps,
): AssistantTool<typeof input, typeof output> {
  const tool: AssistantTool<typeof input, typeof output> = {
    name: 'add_recipe_photo',
    title: 'Add a recipe photo',
    description:
      "Adds a picture from a public recipe website to one of the NestPrep household's own recipes (kind own), as its cover or one more gallery picture. Pass the https link of the image file itself, which you found on the recipe's page; NestPrep fetches it, checks it is a real JPEG, PNG or WebP picture, and keeps a private copy for the household credited to its source. A photo the member took or attached cannot be added this way — they add it in the NestPrep app. Making it the cover replaces the cover there now, so confirm with the member first.",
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
          'Recipe photos are switched off in NestPrep right now.',
        );
      }
      const recipeId = ownRecipeIdOf(args.recipe_id);
      const link = pageLink(args.image_url);
      if (link === null || !link.startsWith('https:'))
        throw refusedImage('not a public https link');
      const ref = householdRef(store, principal.householdId)
        .collection(HOUSEHOLD_RECIPES)
        .doc(recipeId);
      const before = await photosOf(ref);
      requireRoom(before, args.as);
      await consumeWriteAllowance(store, principal, now);

      const original = await deps.fetchImage(new URL(link)).catch((error: unknown) => {
        throw refusedImage(error instanceof FetchRefused ? error.reason : 'unreachable');
      });
      const cuts = await cutRecipePhoto(original).catch((error: unknown) => {
        if (error instanceof RecipePhotoRefused) {
          throw new AssistantRefusal('badRequest', error.problem, PROBLEMS[error.problem]);
        }
        throw error;
      });

      const photoId = newRecipePhotoId();
      const photo = ownRecipePhoto(principal.householdId, recipeId, {
        photoId,
        credit: args.credit?.trim() || before.sourceName,
        sourceUrl: before.sourceUrl,
      });
      const objects = deps.objects();
      const stamp = { uploadedByUid: principal.uid };
      const uploads = await Promise.allSettled([
        objects.save(photo.hero, cuts.hero, 'image/jpeg', PHOTO_CACHE, stamp),
        objects.save(photo.card, cuts.card, 'image/jpeg', PHOTO_CACHE, stamp),
      ]);
      const failed = uploads.find((upload) => upload.status === 'rejected');
      if (failed !== undefined) {
        await objects.deleteObjects([photo.hero, photo.card]).catch(() => undefined);
        throw failed.reason;
      }

      const after = await store
        .runTransaction(async (transaction) => {
          const current = storedPhotos.safeParse((await transaction.get(ref)).data());
          if (!current.success) throw notOwn();
          requireRoom(current.data, args.as);
          const gallery =
            args.as === 'cover' ? current.data.gallery : [...current.data.gallery, photo];
          transaction.update(ref, {
            ...(args.as === 'cover' ? { photo } : { gallery }),
            updatedAt: FieldValue.serverTimestamp(),
          });
          recordActivity(
            transaction,
            store,
            { principal, memberId: access.memberId },
            'add_recipe_photo',
            [{ kind: 'recipe', id: recipeId }],
            now,
          );
          return {
            gallery,
            replaced: args.as === 'cover' ? current.data.photo : null,
          };
        })
        .catch(async (error: unknown) => {
          await objects.deleteObjects([photo.hero, photo.card]).catch(() => undefined);
          throw error;
        });
      if (after.replaced !== null) {
        await objects
          .deleteObjects([after.replaced.hero, after.replaced.card])
          .catch((error: unknown) => {
            logger.warn('replaced recipe cover not removed', {
              householdId: principal.householdId,
              recipeId,
              error: error instanceof Error ? error.name : 'unknown',
            });
          });
      }
      logger.info('assistant recipe photo added', {
        householdId: principal.householdId,
        recipeId,
        grantId: principal.grantId,
        as: args.as,
      });
      return {
        recipe_id: recipeId,
        photo_id: photoId,
        saved_as: args.as,
        replaced_cover: after.replaced !== null,
        gallery_count: after.gallery.length,
      };
    },
  };
  return tool;
}

interface PhotosNow {
  readonly sourceUrl: string | null;
  readonly sourceName: string | null;
  readonly photo: Pick<OwnRecipePhotoDocument, 'card' | 'hero'> | null;
  readonly gallery: readonly Pick<OwnRecipePhotoDocument, 'card' | 'hero'>[];
}

async function photosOf(ref: DocumentReference): Promise<PhotosNow> {
  const snapshot = await ref.get();
  if (!snapshot.exists) {
    throw new AssistantRefusal(
      'notFound',
      'recipeNotFound',
      'There is no recipe with that id in NestPrep. Use an id from search_recipes.',
    );
  }
  const stored = storedPhotos.safeParse(snapshot.data());
  if (!stored.success) throw notOwn();
  return stored.data;
}

function notOwn(): AssistantRefusal {
  return new AssistantRefusal(
    'forbidden',
    'notOwnRecipe',
    'Only recipes this household saved itself can be given a photo.',
  );
}

function requireRoom(photos: PhotosNow, as: 'cover' | 'gallery'): void {
  if (as === 'cover') return;
  if (photos.photo === null) {
    throw new AssistantRefusal(
      'conflict',
      'galleryNeedsCover',
      'This recipe has no cover picture yet: add this one with as: cover.',
    );
  }
  if (photos.gallery.length >= OWN_RECIPE_LIMITS.gallery) {
    throw new AssistantRefusal(
      'conflict',
      'galleryFull',
      `This recipe already has ${String(OWN_RECIPE_LIMITS.gallery)} gallery pictures, the most it may.`,
    );
  }
}

export const addRecipePhoto = addRecipePhotoTool({
  objects: objectStore,
  fetchImage: recipeImageFetch(),
});
