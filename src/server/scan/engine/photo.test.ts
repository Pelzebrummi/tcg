import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { openPhoto, textPicture, turned } from './photo.ts';

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-photo-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** 60 x 40 pixels, left half red, right half blue. */
const picture = (): Sharp =>
  sharp({ create: { width: 60, height: 40, channels: 3, background: '#0000ff' } }).composite([
    { input: { create: { width: 30, height: 40, channels: 3, background: '#ff0000' } }, left: 0, top: 0 },
  ]);
const save = async (name: string, image: Sharp) => {
  const file = path.join(dir, name);
  await image.toFile(file);
  return file;
};
const pixel = (photo: { data: Uint8Array; width: number }, x: number, y: number) =>
  [...photo.data.subarray((y * photo.width + x) * 3, (y * photo.width + x) * 3 + 3)].map((v) => (v > 127 ? 1 : 0));

test('follows the orientation the camera has noted', async () => {
  const photo = await openPhoto(await save('exif.jpg', picture().withMetadata({ orientation: 6 }).jpeg()));
  expect([photo.width, photo.height]).toEqual([40, 60]);
  expect(pixel(photo, 20, 5)).toEqual([1, 0, 0]);
  expect(pixel(photo, 20, 55)).toEqual([0, 0, 1]);
});

test('gives three colours for grey, CMYK, transparent and 16-bit pictures', async () => {
  const files = [
    await save('grey.jpg', picture().greyscale().jpeg()),
    await save('cmyk.jpg', picture().toColourspace('cmyk').jpeg()),
    await save('alpha.png', picture().ensureAlpha(0.5).png()),
    await save('deep.png', picture().toColourspace('rgb16').png()),
    await save('one.png', sharp({ create: { width: 1, height: 1, channels: 3, background: '#000' } }).png()),
  ];
  for (const file of files) {
    const photo = await openPhoto(file);
    expect(photo.data.length, file).toBe(photo.width * photo.height * 3);
  }
  const cmyk = await openPhoto(files[1]!);
  expect(pixel(cmyk, 5, 20)).toEqual([1, 0, 0]);
});

test('shrinks a panorama of 8000 pixels', async () => {
  const file = await save(
    'wide.jpg',
    sharp({ create: { width: 8000, height: 1000, channels: 3, background: '#777' } }),
  );
  const photo = await openPhoto(file);
  expect([photo.width, photo.height]).toEqual([2400, 300]);
});

test('says in German when a file is no picture or incomplete', async () => {
  const text = path.join(dir, 'text.jpg');
  writeFileSync(text, 'not a picture');
  await expect(openPhoto(text)).rejects.toThrow('Das Foto lässt sich nicht öffnen.');
  const noise = Buffer.from(Array.from({ length: 300 * 300 * 3 }, (_, i) => (i * 7919) % 251));
  const whole = await sharp(noise, { raw: { width: 300, height: 300, channels: 3 } })
    .jpeg()
    .toBuffer();
  const half = path.join(dir, 'half.jpg');
  writeFileSync(half, whole.subarray(0, whole.length / 2));
  await expect(openPhoto(half)).rejects.toThrow('Das Foto lässt sich nicht öffnen.');
  await expect(openPhoto(path.join(dir, 'missing.jpg'))).rejects.toThrow('Das Foto lässt sich nicht öffnen.');
});

test('turns clockwise', async () => {
  const photo = await openPhoto(await save('plain.png', picture().png()));
  const right = await turned(photo, 90);
  expect([right.width, right.height]).toEqual([40, 60]);
  expect(pixel(right, 20, 5)).toEqual([1, 0, 0]);
  expect(pixel(await turned(photo, 180), 5, 20)).toEqual([0, 0, 1]);
  expect(pixel(await turned(photo, 270), 20, 5)).toEqual([0, 0, 1]);
  expect(await turned(photo, 0)).toBe(photo);
});

test('prepares a tilted part for the text finder', async () => {
  const photo = await openPhoto(await save('part.png', picture().png()));
  const level = await textPicture(photo, { left: 20, top: 0, width: 20, height: 40 }, 100, 0);
  expect([level.width, level.height]).toEqual([128, 224]);
  expect(pixel(level, 10, 100)).toEqual([1, 0, 0]);
  expect(pixel(level, 90, 100)).toEqual([0, 0, 1]);

  // Turned by 45 degrees against the clock, what was on the left is at the lower left.
  const tilted = await textPicture(photo, { left: 10, top: 0, width: 40, height: 40 }, 200, -45);
  expect([tilted.width % 32, tilted.height % 32]).toEqual([0, 0]);
  expect(pixel(tilted, 100, 180)).toEqual([1, 0, 0]);
  expect(pixel(tilted, 180, 100)).toEqual([0, 0, 1]);
  // Corners in a colour of their own would have edges that the finder takes for text.
  expect(pixel(tilted, 2, 200)).toEqual([1, 0, 0]);
  expect(pixel(tilted, 281, 80)).toEqual([0, 0, 1]);
});
