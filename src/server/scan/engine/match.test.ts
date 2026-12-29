import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { PrintInput } from '#games/types.ts';
import { importCatalog } from '../../db/catalog-writer.ts';
import { openCatalogDb } from '../../db/open.ts';
import { DIM } from './fingerprint.ts';
import { type Gallery, loadGallery, writeGallery } from './gallery.ts';
import { findMatches, findSameCard, highest } from './match.ts';
import { openPrints, type Prints } from './prints.ts';

let dir: string;
let prints: Prints;
let gallery: Gallery;

const print = (set: string, lang: string, number: string, image: string | null, more: Partial<PrintInput> = {}) => ({
  key: `pokemon/${set}/${number}`,
  setKey: `pokemon/${set}`,
  langs: [lang],
  name: 'Webarak',
  number,
  image,
  group: 'spinarak',
  variants: [{ key: 'holo', label: 'Holo' }],
  ...more,
});

beforeEach(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-match-'));
  const file = path.join(dir, 'catalog.db');
  const db = openCatalogDb(file);
  await importCatalog(db, 'pokemon', 1, async (out) => {
    out.set({ key: 'pokemon/de', lang: 'de', name: 'Optimale Ordnung', nameAlt: 'Perfect Order' });
    out.set({ key: 'pokemon/en', lang: 'en', name: 'Perfect Order' });
    out.set({ key: 'pokemon/promo', lang: 'en', name: 'Promos' });
    out.print(
      print('de', 'de', '001', 'picture-de', {
        variants: [
          { key: 'holo', label: 'Holo' },
          { key: 'stamped', label: 'Stempel', image: 'picture-stamp' },
        ],
      }),
    );
    out.print(print('en', 'en', '001', 'picture-en'));
    out.print(print('en', 'en', '002', null));
    out.print(print('promo', 'en', '001', 'picture-en', { reprint: true, group: null }));
  });
  db.close();
  prints = openPrints(file);
  const names = ['picture-de', 'picture-en', 'picture-stamp', 'picture-unknown'];
  writeGallery(
    dir,
    { date: '2026-12-29', model: 'm' },
    names.map((image) => ({ image, vector: new Int8Array(DIM) })),
  );
  gallery = loadGallery(dir);
});
afterEach(() => {
  prints.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** One value per picture, in the order of the gallery. */
const similar = (values: Record<string, number>): Float32Array => {
  const similarities = new Float32Array(gallery.count);
  for (const [image, value] of Object.entries(values)) similarities[gallery.rowOf(image)!] = value;
  return similarities;
};

test('finds every print of the similar pictures, best first', () => {
  const found = findMatches(
    similar({ 'picture-en': 0.95, 'picture-stamp': 0.92, 'picture-de': 0.8, 'picture-unknown': 0.96 }),
    gallery,
    prints,
  );
  expect(found.map((match) => [match.print.key, match.variantKey, match.similarity.toFixed(2)])).toEqual([
    ['pokemon/en/001', null, '0.95'],
    ['pokemon/promo/001', null, '0.95'],
    ['pokemon/de/001', 'stamped', '0.92'],
  ]);
  expect(found[0]!.print).toEqual({
    key: 'pokemon/en/001',
    game: 'pokemon',
    langs: ['en'],
    number: '001',
    group: 'spinarak',
    setNames: ['Perfect Order'],
    image: 'picture-en',
    reprint: false,
  });
  expect(found[1]!.print.reprint).toBe(true);
  expect(found[2]!.print.setNames).toEqual(['Optimale Ordnung', 'Perfect Order']);
});

test('names a variant only when its picture is clearly ahead of the normal one', () => {
  const variant = (values: Record<string, number>) => findMatches(similar(values), gallery, prints)[0]?.variantKey;
  expect(variant({ 'picture-stamp': 0.95, 'picture-de': 0.89 })).toBe('stamped');
  expect(variant({ 'picture-stamp': 0.95, 'picture-de': 0.92 })).toBeNull();
});

test('finds the same card in another language with its own similarity', () => {
  const similarities = similar({ 'picture-de': 0.95, 'picture-en': 0.9 });
  const [german] = findMatches(similarities, gallery, prints);
  const search = { similarities, gallery, prints };
  const english = findSameCard(german!.print, 0.95, ['en'], search);
  // The second one has no picture and counts as similar as the card it was found through.
  expect(english.map((match) => [match.print.key, match.similarity.toFixed(2)])).toEqual([
    ['pokemon/en/001', '0.90'],
    ['pokemon/en/002', '0.95'],
  ]);
  expect(findSameCard(german!.print, 0.95, ['fr'], search)).toEqual([]);
  expect(findSameCard(german!.print, 0.95, null, search)).toHaveLength(3);
  expect(findSameCard({ ...german!.print, group: null }, 0.95, ['en'], search)).toEqual([]);
});

test('knows the numbers without a total', () => {
  expect(prints.numbers('pokemon')).toEqual(['001', '002']);
  expect(prints.numbers('cyberpunk')).toEqual([]);
});

test('names the highest similarity', () => {
  expect(highest(new Float32Array([-0.5, 0.25, 0.125]))).toBe(0.25);
});
