import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { DIM, quantise } from './fingerprint.ts';
import { loadGallery, writeGallery } from './gallery.ts';
import { createSearch } from './search.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-search-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Repeatable noise, so a failure can be looked at. */
const noise = (seed: number) => {
  let state = seed;
  return Float32Array.from({ length: DIM }, () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff - 0.5;
  });
};
const cosine = (a: Float32Array, b: Float32Array) => {
  const dot = (x: Float32Array, y: Float32Array) => x.reduce((sum, value, i) => sum + value * y[i]!, 0);
  return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
};

test('gives the cosine of every picture for every crop', async () => {
  const pictures = Array.from({ length: 40 }, (_, i) => noise(i + 1));
  const name = (i: number) => `p${String(i).padStart(2, '0')}`;
  writeGallery(
    dir,
    { date: '2026-12-29', model: 'm' },
    pictures.map((vector, i) => ({ image: name(i), vector: quantise(vector) })),
  );
  const gallery = loadGallery(dir);
  const search = await createSearch(gallery, 2);

  const queries = [
    pictures[7]!,
    noise(99).map((value, i) => value + 2 * pictures[21]![i]!),
    pictures[3]!.map((v) => -v),
  ];
  const found = await search(queries.map((vector) => quantise(vector)));

  expect(found).toHaveLength(3);
  found.forEach((similarities, q) => {
    expect(similarities).toHaveLength(40);
    pictures.forEach((picture, i) => {
      expect(similarities[gallery.rowOf(name(i))!]).toBeCloseTo(cosine(queries[q]!, picture), 2);
    });
  });
  expect(found[0]![7]).toBeCloseTo(1, 5);
  expect(found[2]![3]).toBeCloseTo(-1, 5);
});

test('an empty fingerprint is similar to nothing', async () => {
  writeGallery(dir, { date: '2026-12-29', model: 'm' }, [{ image: 'a', vector: new Int8Array(DIM) }]);
  const search = await createSearch(loadGallery(dir), 2);
  expect([...(await search([quantise(noise(1))]))[0]!]).toEqual([0]);
  expect([...(await search([new Int8Array(DIM)]))[0]!]).toEqual([0]);
});
