import { beforeEach, expect, test } from 'vitest';
import { photoOfFile } from './photo.ts';
import { fakeCanvas } from './testing.tsx';

let canvas: ReturnType<typeof fakeCanvas>;
beforeEach(() => {
  canvas = fakeCanvas();
});

const file = (type: string) => new File(['x'], 'bild', { type });

test('a photo is sent as a JPEG of at most 2,400 pixels', async () => {
  canvas.decodes({ width: 4032, height: 3024 });
  const { jpeg, preview } = await photoOfFile(file('image/heic'));
  expect(await jpeg).toMatchObject({ type: 'image/jpeg' });
  expect(await jpeg).toBeInstanceOf(Blob);
  expect(canvas.encoded()).toEqual([{ width: 2400, height: 1800 }]);
  expect(preview).toMatch(/^data:image\/jpeg/);
});

test('a small picture keeps its size', async () => {
  canvas.decodes({ width: 600, height: 800 });
  await (await photoOfFile(file('image/png'))).jpeg;
  expect(canvas.encoded()).toEqual([{ width: 600, height: 800 }]);
});

test('transparent parts of a PNG become white', async () => {
  canvas.decodes({ width: 600, height: 800 });
  await photoOfFile(file('image/png'));
  expect(canvas.fills()[0]).toEqual({ style: '#fff', area: [0, 0, 600, 800] });
});

test('the memory of large pictures is given back at once', async () => {
  const bitmap = canvas.decodes({ width: 4032, height: 3024 });
  await (await photoOfFile(file('image/jpeg'))).jpeg;
  expect(bitmap?.close).toHaveBeenCalled();
  expect(canvas.made().every(({ width }) => width === 0)).toBe(true);
});
