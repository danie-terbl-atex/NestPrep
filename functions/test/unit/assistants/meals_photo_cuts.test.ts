import { crc32, deflateSync } from 'node:zlib';

import sharp, { type Sharp } from 'sharp';
import { describe, expect, it } from 'vitest';

import {
  CARD_EDGE,
  HERO_EDGE,
  PHOTO_MAX_BYTES,
  RecipePhotoRefused,
  cutRecipePhoto,
  imageKindOf,
} from '../../../src/assistants/mcp/tools/meals/recipe_photo_cuts';

/**
 * The recipe-photo pipeline on real pictures made here with sharp (assistants
 * ADR-0007 D3): the app's two sizes, upright, with nothing of the original's
 * metadata, under the Storage rules' 2 MB, and a refusal — before any decode
 * — for anything that is not a JPEG, PNG or WebP or claims over 40 MP.
 */

function picture(width: number, height: number): Sharp {
  return sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 120, b: 40 } },
  });
}

async function noisy(width: number, height: number): Promise<Buffer> {
  const pixels = Buffer.alloc(width * height * 3);
  for (let index = 0; index < pixels.length; index++) {
    pixels[index] = (index * 2_654_435_761) >>> 24;
  }
  return sharp(pixels, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 100 })
    .toBuffer();
}

/** A PNG whose header claims [width] × [height], with a few bytes of pixels behind it. */
function claimedPng(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(2, 9);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.alloc(64))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function refusal(bytes: Uint8Array): Promise<string> {
  try {
    await cutRecipePhoto(bytes);
    return 'cut';
  } catch (error) {
    if (error instanceof RecipePhotoRefused) return error.problem;
    throw error;
  }
}

describe('cutting a recipe site’s picture', () => {
  it('makes a 1200 px hero and a 640 px card, both JPEG', async () => {
    const cuts = await cutRecipePhoto(await picture(3000, 2000).jpeg().toBuffer());
    const hero = await sharp(cuts.hero).metadata();
    const card = await sharp(cuts.card).metadata();
    expect([hero.format, hero.width, hero.height]).toEqual(['jpeg', HERO_EDGE, 800]);
    expect([card.format, card.width, card.height]).toEqual(['jpeg', CARD_EDGE, 427]);
  });

  it('never enlarges a small picture', async () => {
    const cuts = await cutRecipePhoto(await picture(500, 400).png().toBuffer());
    expect((await sharp(cuts.hero).metadata()).width).toBe(500);
    expect((await sharp(cuts.card).metadata()).width).toBe(500);
  });

  it('reads PNG with transparency and WebP, and writes JPEG', async () => {
    const png = await sharp({
      create: { width: 800, height: 800, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    const webp = await picture(900, 600).webp().toBuffer();
    for (const bytes of [png, webp]) {
      const cuts = await cutRecipePhoto(bytes);
      expect(imageKindOf(cuts.hero)).toBe('jpeg');
      expect(imageKindOf(cuts.card)).toBe('jpeg');
    }
  });

  it('turns a sideways photo upright and keeps none of its metadata', async () => {
    const sideways = await picture(1600, 900)
      .jpeg()
      .withMetadata({ orientation: 6, exif: { IFD0: { Copyright: 'somebody', Artist: 'GPS' } } })
      .toBuffer();
    expect((await sharp(sideways).metadata()).exif).toBeDefined();
    const cuts = await cutRecipePhoto(sideways);
    const hero = await sharp(cuts.hero).metadata();
    expect([hero.width, hero.height]).toEqual([675, HERO_EDGE]);
    expect(hero.exif).toBeUndefined();
    expect(hero.orientation).toBeUndefined();
    expect(hero.icc).toBeUndefined();
  });

  it('keeps a busy picture within the 2 MB the Storage rules allow', async () => {
    const cuts = await cutRecipePhoto(await noisy(2400, 2400));
    expect(cuts.hero.length).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
    expect(cuts.card.length).toBeLessThanOrEqual(PHOTO_MAX_BYTES);
  });

  it('refuses what its bytes say is not a JPEG, PNG or WebP, whatever it is called', async () => {
    const gif = await picture(40, 40).gif().toBuffer();
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    const html = Buffer.from('<!doctype html><title>not a picture</title>');
    for (const bytes of [gif, svg, html, Buffer.alloc(0)]) {
      expect(await refusal(bytes)).toBe('notAnImage');
    }
  });

  it('refuses a picture claiming more than 40 megapixels before decoding it', async () => {
    expect(await refusal(claimedPng(8000, 5001))).toBe('tooManyPixels');
  });

  it('refuses a picture that starts right and is broken after', async () => {
    const jpeg = await picture(600, 400).jpeg().toBuffer();
    expect(await refusal(jpeg.subarray(0, 200))).toBe('unreadable');
  });
});
