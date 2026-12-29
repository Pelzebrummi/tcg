import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { inject } from 'vitest';
import { GAMES } from '#games/index.ts';
import type { CatalogWriter, PrintInput } from '#games/types.ts';
import type { UserInfo } from '#shared/api.ts';
import { createFolders, paths } from './config.ts';
import type { AppContext } from './context.ts';
import { importCatalog } from './db/catalog-writer.ts';
import { type Db, openCatalogDb, openDatabases } from './db/open.ts';
import { registerErrors } from './http.ts';
import type { JobId } from './jobs/types.ts';

// Shared by the tests of all features. Not imported by the app.

export const TODAY = '2026-12-29';
export const NOW = new Date('2026-12-29T12:00:00Z');
export const OWNER: UserInfo = { id: 1, name: 'Anna', admin: true };
export const GUEST: UserInfo = { id: 2, name: 'Ben', admin: false };

const variant = (
  key: string,
  label: string,
  product: number | null,
  more: Partial<PrintInput['variants'][number]> = {},
) => ({
  key,
  label,
  price: product === null ? null : { cardmarket: { product, alt: false } },
  ...more,
});

/** Six Pokémon prints in three languages: two finishes, one expensive card, one estimate, one without a price. */
export const pokemonSample = async (out: CatalogWriter): Promise<void> => {
  const de = 'pokemon/german/perfect-order';
  const ja = 'pokemon/japanese/nihil-zero';
  const ko = 'pokemon/korean/nullifying-zero';
  out.set({
    key: de,
    lang: 'de',
    name: 'Optimale Ordnung',
    nameAlt: 'Perfect Order',
    code: 'POR',
    series: 'Mega-Entwicklung',
    released: '2026-03-27',
    total: 88,
  });
  out.set({
    key: ja,
    lang: 'ja',
    name: 'ムニキスゼロ',
    nameAlt: 'Nihil Zero',
    code: 'M3',
    series: 'Mega-Entwicklung',
    released: '2026-01-23',
    total: 80,
  });
  out.set({
    key: ko,
    lang: 'ko',
    name: '니힐제로',
    nameAlt: 'Nullifying Zero',
    code: 'M3',
    series: 'Mega-Entwicklung',
    released: '2026-03-06',
    total: 80,
  });
  out.print({
    key: `${de}/001`,
    setKey: de,
    langs: ['de'],
    name: 'Webarak',
    aka: ['Spinarak'],
    number: '001/088',
    rarity: 'Common',
    rarityRank: 1,
    category: 'pokemon',
    artist: 'Mina Nakai',
    image: 'aa01',
    attrs: { types: ['Grass'], hp: 60, stage: 'Basis', species: ['Webarak'] },
    group: 'spinarak-1',
    variants: [
      variant('non-holo', 'Normal', 1001, { finish: 'non_holo', isDefault: true }),
      variant('reverse-holo', 'Reverse Holo', null, {
        finish: 'reverse_holo',
        price: { cardmarket: { product: 1001, alt: true } },
      }),
    ],
  });
  out.print({
    key: `${de}/012`,
    setKey: de,
    langs: ['de'],
    name: 'Silvarro ex',
    aka: ['Decidueye ex'],
    number: '012/088',
    rarity: 'Double Rare',
    rarityRank: 5,
    category: 'pokemon',
    artist: 'aky CG Works',
    image: 'aa12',
    attrs: { types: ['Grass'], hp: 320, stage: 'Phase 2', species: ['Silvarro'] },
    group: 'decidueye-1',
    variants: [variant('holo', 'Holo', 1012, { finish: 'holo' })],
  });
  out.print({
    key: `${de}/120`,
    setKey: de,
    langs: ['de'],
    name: 'Mega-Zygarde ex',
    aka: ['Mega Zygarde ex'],
    number: '120/088',
    rarity: 'Special Illustration Rare',
    rarityRank: 9,
    category: 'pokemon',
    artist: 'Akira Komayama',
    image: 'aa120',
    attrs: { types: ['Fighting'], hp: 350, stage: 'Basis', species: ['Zygarde'] },
    group: 'zygarde-1',
    variants: [variant('holo', 'Holo', 1120, { finish: 'holo' })],
  });
  out.print({
    key: `${de}/086`,
    setKey: de,
    langs: ['de'],
    name: 'Basis-Pflanzen-Energie',
    aka: ['Grass Energy'],
    number: '086/088',
    rarity: null,
    category: 'energy',
    image: 'aa86',
    attrs: {},
    group: null,
    variants: [variant('non-holo', 'Normal', null, { finish: 'non_holo' })],
  });
  out.print({
    key: `${ja}/012`,
    setKey: ja,
    langs: ['ja'],
    name: 'ジュナイパーex',
    nameAlt: 'Silvarro ex',
    aka: ['Decidueye ex'],
    number: '012/080',
    rarity: 'Double Rare (RR)',
    rarityRank: 5,
    category: 'pokemon',
    artist: 'aky CG Works',
    image: 'bb12',
    attrs: { types: ['Grass'], hp: 320, stage: 'Phase 2', species: ['Silvarro'] },
    group: 'decidueye-1',
    variants: [variant('holo', 'Holo', 2012, { finish: 'holo' })],
  });
  out.print({
    key: `${ko}/012`,
    setKey: ko,
    langs: ['ko'],
    name: '모크나이퍼 ex',
    nameAlt: 'Silvarro ex',
    aka: ['Decidueye ex'],
    number: '012/080',
    rarity: 'Double Rare (RR)',
    rarityRank: 5,
    category: 'pokemon',
    artist: 'aky CG Works',
    image: 'cc12',
    attrs: { types: ['Grass'], hp: 320, stage: 'Phase 2', species: ['Silvarro'] },
    group: 'decidueye-1',
    variants: [
      variant('holo', 'Holo', null, {
        finish: 'holo',
        price: { cardmarket: { product: 2012, alt: false }, estimate: true },
      }),
    ],
  });
  out.text(de, {
    [`${de}/012`]: {
      facts: [{ label: 'KP', value: '320' }],
      blocks: [
        { kind: 'attack', title: 'Phantomfeder', cost: 'Pflanze', value: '130', text: 'Dieses Pokémon wird geheilt.' },
      ],
    },
  });
  out.moved('pokemon/german/perfect-order-old/012', `${de}/012`);
};

/** Three Cyberpunk prints; the retail ones exist in two languages. */
export const cyberpunkSample = async (out: CatalogWriter): Promise<void> => {
  const retail = 'cyberpunk/MS01-WNC/retail';
  const beta = 'cyberpunk/MS01-WNC/beta';
  out.set({
    key: beta,
    lang: 'en',
    name: 'Welcome to Night City (Beta)',
    code: 'MS01',
    series: 'Block A',
    released: '2026-09-01',
    total: 171,
  });
  out.set({
    key: retail,
    lang: 'en',
    name: 'Welcome to Night City',
    code: 'MS01',
    series: 'Block A',
    released: '2026-11-06',
    total: 171,
  });
  const johnny = {
    name: 'Johnny Silverhand',
    category: 'unit',
    attrs: { color: 'Red', cost: 6, power: 8, ram: 2, sell: false, tags: ['Merc', 'Rocker'] },
    group: 'johnny-1',
  };
  out.print({
    ...johnny,
    key: `${beta}/011`,
    setKey: beta,
    langs: ['en'],
    number: 'β011',
    rarity: 'Epic',
    rarityRank: 4,
    image: '714100',
    variants: [variant('foil', 'Foil', 9011, { finish: 'foil' })],
  });
  out.print({
    ...johnny,
    key: `${retail}/011`,
    setKey: retail,
    langs: ['en', 'fr'],
    number: '011',
    rarity: 'Epic',
    rarityRank: 4,
    image: '715054',
    variants: [variant('foil', 'Foil', 9111, { finish: 'foil' })],
  });
  out.print({
    ...johnny,
    key: `${retail}/168`,
    setKey: retail,
    langs: ['en', 'fr'],
    number: '168',
    rarity: 'Iconic Legend',
    rarityRank: 6,
    image: '715168',
    variants: [
      variant('foil', 'Foil', null, { finish: 'foil', price: { tcgplayer: { product: 715168, sub: 'Foil' } } }),
    ],
  });
};

/** Current value per product in cents, confirmed on `day`. */
export const setPrice = (
  dir: { catalogDb: string },
  source: 'cardmarket' | 'tcgplayer',
  product: number,
  sub: string,
  value: number | null,
  day = TODAY,
  flags = '',
): void => {
  const db = openCatalogDb(dir.catalogDb);
  db.prepare(
    `INSERT OR REPLACE INTO price (source, product, sub, day, trend, avg7, avg30, avg, low, value, value_day, flags)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(source, product, sub, day, value, value, value, value, value, value, value === null ? null : day, flags);
  db.close();
};

declare module 'vitest' {
  export interface ProvidedContext {
    /** Folder with the databases of buildSamples, see testing-setup.ts. */
    samples: string;
  }
}

/** Writes the sample catalogue, prices and two accounts into a new folder. */
export const buildSamples = async (): Promise<string> => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-samples-'));
  const p = paths(dir);
  createFolders(p);
  const cat: Db = openCatalogDb(p.catalogDb);
  await importCatalog(cat, 'pokemon', 1, pokemonSample);
  await importCatalog(cat, 'cyberpunk', 1, cyberpunkSample);
  cat.close();
  setPrice(p, 'cardmarket', 1001, '', 5);
  setPrice(p, 'cardmarket', 1001, 'alt', 20);
  setPrice(p, 'cardmarket', 1012, '', 450);
  setPrice(p, 'cardmarket', 1120, '', 25000);
  setPrice(p, 'cardmarket', 2012, '', 300);
  setPrice(p, 'cardmarket', 9011, '', 2500);
  setPrice(p, 'cardmarket', 9111, '', 1200);
  setPrice(p, 'tcgplayer', 715168, 'Foil', 160000);

  const db = openDatabases(p);
  const addUser = db.prepare('INSERT INTO user (id, name, password, admin, created_at) VALUES (?, ?, ?, ?, ?)');
  for (const user of [OWNER, GUEST]) addUser.run(user.id, user.name, 'unusable', user.admin ? 1 : 0, NOW.toISOString());
  db.close();
  return dir;
};

export interface TestContext extends AppContext {
  /** Jobs that were requested, in order. */
  requested: JobId[];
  close(): void;
}

/** A complete server context in its own temporary folder, with the sample catalogue, prices and two accounts. */
export const testContext = async (change: Partial<AppContext> = {}): Promise<TestContext> => {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), 'kartei-test-'));
  const p = paths(dataDir);
  createFolders(p);
  // Building them anew for every test would take most of the time.
  const samples = paths(inject('samples'));
  copyFileSync(samples.appDb, p.appDb);
  copyFileSync(samples.catalogDb, p.catalogDb);
  const db = openDatabases(p);

  const requested: JobId[] = [];
  const unavailable = async (): Promise<never> => {
    throw new Error('not available in this test');
  };
  return {
    config: { dataDir, port: 0, version: '1.0.0-test', webDir: path.join(dataDir, 'no-web') },
    paths: p,
    db,
    games: GAMES,
    jobs: {
      run: async (id) => {
        requested.push(id);
        return { ok: true, message: '' };
      },
      states: () => [],
      stop: async () => {},
    },
    recogniser: {
      state: () => ({ state: 'ready', progress: null, message: null }),
      warm: () => {},
      recognise: unavailable,
      fingerprint: unavailable,
      reload: async () => {},
      stop: async () => {},
    },
    net: { get: unavailable, download: unavailable },
    now: () => NOW,
    ...change,
    requested,
    close: () => {
      db.close();
      rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    },
  };
};

/** The routes of single features with a signed-in user, without the real login. */
export const testServer = (
  ctx: AppContext,
  register: ((app: FastifyInstance, ctx: AppContext) => void)[],
  user: UserInfo = OWNER,
): FastifyInstance => {
  const app = Fastify({ bodyLimit: 2 * 1024 * 1024 });
  registerErrors(app);
  app.addHook('onRequest', async (request) => {
    request.user = user;
  });
  for (const add of register) add(app, ctx);
  return app;
};
