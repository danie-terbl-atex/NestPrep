import type { Metadata, default as Sharp } from 'sharp';

/**
 * A picture from a recipe site cut into the two JPEGs the app makes of a
 * photo (recipes ADR-0007; assistants ADR-0007 D3): a hero of at most 1200 px
 * on its long edge, and a 640 px card made from the hero, each turned upright,
 * stripped of every metadata block and at most 2 MB — what the Storage rules
 * accept from a phone. Only JPEG, PNG and WebP are read, decided by the bytes
 * and never by a header, and nothing over 40 megapixels is decoded, the app's
 * own bound (`recipe_image_fetcher.dart`). sharp is loaded on first use, so
 * no other Function pays for libvips at a cold start, with its operation cache
 * off, so a 256 MiB instance keeps no picture between calls; a 40 MP picture
 * streams through in under 50 MB (measured 2026-12-03).
 */

export const PHOTO_MAX_PIXELS = 40_000_000;
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const HERO_EDGE = 1200;
export const CARD_EDGE = 640;

const QUALITIES = [82, 72, 62, 50] as const;

export interface RecipePhotoCuts {
  readonly hero: Buffer;
  readonly card: Buffer;
}

export type PhotoProblem = 'notAnImage' | 'tooManyPixels' | 'unreadable' | 'tooLarge';

export class RecipePhotoRefused extends Error {
  constructor(readonly problem: PhotoProblem) {
    super(`recipe photo refused: ${problem}`);
    this.name = 'RecipePhotoRefused';
  }
}

export type ImageKind = 'jpeg' | 'png' | 'webp';

/** What the first bytes say the file is, or null for anything else. */
export function imageKindOf(bytes: Uint8Array): ImageKind | null {
  const starts = (offset: number, ...values: number[]): boolean =>
    values.every((value, index) => bytes[offset + index] === value);
  if (starts(0, 0xff, 0xd8, 0xff)) return 'jpeg';
  if (starts(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (starts(0, 0x52, 0x49, 0x46, 0x46) && starts(8, 0x57, 0x45, 0x42, 0x50)) return 'webp';
  return null;
}

let loaded: Promise<typeof Sharp> | null = null;

function sharpOnce(): Promise<typeof Sharp> {
  loaded ??= import('sharp').then(({ default: sharp }) => {
    sharp.cache(false);
    return sharp;
  });
  return loaded;
}

export async function cutRecipePhoto(original: Uint8Array): Promise<RecipePhotoCuts> {
  if (imageKindOf(original) === null) throw new RecipePhotoRefused('notAnImage');
  const hero = await fitted(original, HERO_EDGE, true);
  return { hero, card: await fitted(hero, CARD_EDGE, false) };
}

async function fitted(bytes: Uint8Array, edge: number, checkPixels: boolean): Promise<Buffer> {
  if (checkPixels) {
    const { width, height, pages = 1 } = await metadataOf(bytes);
    if (width <= 0 || height <= 0) throw new RecipePhotoRefused('unreadable');
    if (width * height * Math.max(pages, 1) > PHOTO_MAX_PIXELS) {
      throw new RecipePhotoRefused('tooManyPixels');
    }
  }
  for (const quality of QUALITIES) {
    const cut = await encoded(bytes, edge, quality);
    if (cut.length <= PHOTO_MAX_BYTES) return cut;
  }
  throw new RecipePhotoRefused('tooLarge');
}

async function metadataOf(bytes: Uint8Array): Promise<Metadata> {
  try {
    return await (await sharpOnce())(bytes, { limitInputPixels: false }).metadata();
  } catch {
    throw new RecipePhotoRefused('unreadable');
  }
}

async function encoded(bytes: Uint8Array, edge: number, quality: number): Promise<Buffer> {
  try {
    const sharp = await sharpOnce();
    return await sharp(bytes, { limitInputPixels: PHOTO_MAX_PIXELS, failOn: 'error' })
      .rotate()
      .resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new RecipePhotoRefused('unreadable');
  }
}
