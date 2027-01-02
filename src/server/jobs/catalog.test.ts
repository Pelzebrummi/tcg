import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { CatalogSource } from '#games/types.ts';
import { countPrints } from '../db/catalog-writer.ts';
import { pokemonProducts, pokemonSample } from '../testing.ts';
import { runCatalog } from './catalog.ts';
import { readCatalogInfo } from './info.ts';
import { sampleGame, type TestWork, testWork } from './testing.ts';

let work: TestWork;
let version: string;
let revision: number;
let load: CatalogSource['load'];
let now: Date;
beforeEach(() => {
  version = 'v1';
  revision = 1;
  now = new Date('2026-12-20T12:00:00Z');
  load = async (io, out) => {
    io.note('Unbekannte Edition 6899.');
    await pokemonSample(out);
  };
  const catalog: CatalogSource = {
    get revision() {
      return revision;
    },
    minPrints: 1,
    version: async () => version,
    load: (io, out) => load(io, out),
  };
  const nowhere = { get: async () => new Response(), download: async () => {} };
  work = testWork(nowhere, sampleGame({ catalog }), () => now);
});
afterEach(() => work.close());

test('imports a new version and remembers version, day and notes', async () => {
  const { changed, message } = await runCatalog(work);
  expect([changed, message]).toEqual([true, '6 Karten aus 3 Sets übernommen.']);
  expect(readCatalogInfo(work.db, 'pokemon')).toEqual({
    version: '1/v1',
    day: '2026-12-20',
    checked: '2026-12-20',
    notes: ['Unbekannte Edition 6899.'],
  });
});

test('says how many products came along', async () => {
  load = async (_io, out) => {
    await pokemonSample(out);
    await pokemonProducts(out);
  };
  expect((await runCatalog(work)).message).toBe('6 Karten und 3 Produkte aus 4 Sets übernommen.');
});

test('leaves an unchanged version alone and only notes that it was checked', async () => {
  await runCatalog(work);
  load = async () => {
    throw new Error('must not be called');
  };
  now = new Date('2026-12-27T12:00:00Z');
  expect((await runCatalog(work)).changed).toBe(false);
  expect(readCatalogInfo(work.db, 'pokemon')).toMatchObject({ day: '2026-12-20', checked: '2026-12-27' });
});

test('imports the same version again after a change of the module', async () => {
  await runCatalog(work);
  expect((await runCatalog(work)).changed).toBe(false);
  revision = 2;
  expect((await runCatalog(work)).changed).toBe(true);
});

test('imports the same version again after an import that had to leave something out', async () => {
  const whole = load;
  load = async (io, out) => {
    io.incomplete('TCGplayer war nicht erreichbar.');
    await pokemonSample(out);
  };
  mkdirSync(work.dir, { recursive: true });
  const big = path.join(work.dir, 'data.zip');
  writeFileSync(big, Buffer.alloc(6_000_000));
  expect((await runCatalog(work)).changed).toBe(true);
  expect(readCatalogInfo(work.db, 'pokemon')?.notes).toEqual([
    'TCGplayer war nicht erreichbar. Kartei versucht es morgen wieder.',
  ]);
  expect(existsSync(big)).toBe(true);

  load = whole;
  expect((await runCatalog(work)).changed).toBe(true);
  expect(readCatalogInfo(work.db, 'pokemon')?.notes).toEqual(['Unbekannte Edition 6899.']);
  expect(existsSync(big)).toBe(false);
  expect((await runCatalog(work)).changed).toBe(false);
});

test('keeps catalogue, version and downloads when the import fails', async () => {
  await runCatalog(work);
  version = 'v2';
  mkdirSync(work.dir, { recursive: true });
  const big = path.join(work.dir, 'data.zip');
  writeFileSync(big, Buffer.alloc(6_000_000));
  const good = load;
  load = async (_io, out) => {
    out.set({ key: 'pokemon/x', lang: 'de', name: 'X' });
    throw new Error('connection lost');
  };
  await expect(runCatalog(work)).rejects.toThrow('connection lost');
  expect(countPrints(work.db, 'pokemon')).toBe(6);
  expect(readCatalogInfo(work.db, 'pokemon')?.version).toBe('1/v1');
  expect(existsSync(big)).toBe(true);

  load = good;
  const small = path.join(work.dir, 'state.json');
  writeFileSync(small, '{}');
  await runCatalog(work);
  expect(readCatalogInfo(work.db, 'pokemon')?.version).toBe('1/v2');
  expect([existsSync(big), existsSync(small)]).toEqual([false, true]);
});
