import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { importCatalog, readPriceRefs } from '#server/db/catalog-writer.ts';
import { type Db, openCatalogDb } from '#server/db/open.ts';
import { fakeSource } from '../lib/testing.ts';
import { catalog } from './catalog.ts';
import { pokemon } from './index.ts';
import { RELEASE, SUM, sampleFiles, sampleShops, sampleSource, sampleZip, shopAnswers } from './testing.ts';

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-pokemon-'));
  db = openCatalogDb(path.join(dir, 'catalog.db'));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true });
});

/** Runs a real import and returns the messages for the owner. */
const run = async (files: ReturnType<typeof sampleFiles>): Promise<string[]> => {
  const source = sampleSource(dir, { files });
  await importCatalog(db, 'pokemon', 1, (out) => catalog.load(source, out));
  return source.notes;
};

const print = (key: string): Record<string, unknown> => {
  const row = db.prepare('SELECT * FROM print WHERE key = ?').get(`pokemon/${key}`) as Record<string, string>;
  return { ...row, attrs: JSON.parse(row.attrs!), refs: JSON.parse(row.refs!) };
};
const prices = () => readPriceRefs(db, 'pokemon');
const count = () => db.prepare('SELECT count(*) FROM print WHERE product IS NULL').pluck().get();
const cardsOf = (files: ReturnType<typeof sampleFiles>, name: string) =>
  files[name]!.cards as Record<string, unknown>[];

test('a German card with its facts', async () => {
  await run(sampleFiles());
  expect(print('german/alpha/001')).toMatchObject({
    langs: 'de',
    name: 'Webarak',
    name_alt: null,
    number: '001/003',
    rarity: 'Common',
    category: 'pokemon',
    card_group: 'aa-0',
    reprint: 0,
    // Type, stage and HP come from the English card, because the German one has no recorded text.
    attrs: { species: ['Webarak'], types: ['Grass'], stage: 'Basis', hp: 50 },
    refs: { cardmarket: 100 },
  });
  expect(print('english/alpha/001')).toMatchObject({
    name_alt: 'Webarak',
    refs: { tcgdex: 'alp-001', cardmarket: 100 },
  });
});

test('the German name on a Japanese card, from the German card, from other German cards or from the species', async () => {
  await run(sampleFiles());
  expect(print('japanese/beta/001')).toMatchObject({ name: 'イトマル', name_alt: 'Webarak', card_group: 'aa-0' });
  expect(print('japanese/beta/002')).toMatchObject({ name_alt: 'Mega-Lucario ex', rarity_rank: 4 });
  // No German card tells how this one would be called, but it can still be found by its species.
  expect(print('japanese/beta/003')).toMatchObject({ name_alt: 'Shadow Lizard', attrs: { species: ['Glurak'] } });
  const found = db.prepare("SELECT rowid FROM search WHERE search MATCH 'glurak'").pluck().all();
  expect(found).toEqual([print('japanese/beta/003').id]);
});

test('sets have German names and eras', async () => {
  await run(sampleFiles());
  const set = (key: string) => db.prepare('SELECT * FROM card_set WHERE key = ?').get(`pokemon/${key}`);
  expect(set('japanese/beta')).toMatchObject({
    lang: 'ja',
    name: 'ベータ',
    name_alt: 'Erste Ordnung',
    code: 'TST',
    series: 'Original Series',
    released: '2026-03-01',
    prints: 3,
  });
  expect(set('english/alpha')).toMatchObject({ series: 'Mega-Entwicklung' });
  expect(set('korean/beta')).toMatchObject({ name: '베타', name_alt: null });
});

test('sets have the code on their cards, and the other one still finds them', async () => {
  const files = JSON.stringify(sampleFiles());
  await run(JSON.parse(files.replaceAll('"code":"TST"', '"code":"PR-SV","printedCode":"SVP DE"')));
  expect(db.prepare('SELECT DISTINCT code FROM card_set').pluck().all()).toEqual(['SVP']);
  expect(db.prepare(`SELECT count(*) FROM search WHERE search MATCH '"pr-sv"'`).pluck().get()).toBe(count());
});

test('prices are borrowed from the English and the Japanese card', async () => {
  await run(sampleFiles());
  expect(prices().get('pokemon/german/alpha/001|reverse')).toEqual({
    cardmarket: { product: 100, alt: true },
    tcgplayer: { product: 900, sub: 'Reverse Holofoil' },
  });
  expect(prices().get('pokemon/korean/beta/001|normal')).toEqual({
    cardmarket: { product: 200, alt: false },
    estimate: true,
  });
});

test('overrides.json corrects a product for the English card and for the languages that copied it', async () => {
  const names = JSON.stringify(sampleFiles()).replaceAll('english/alpha', 'english/surging-sparks');
  await run(JSON.parse(names.replaceAll('"001"', '"029"').replaceAll('100', '794946')));
  expect(prices().get('pokemon/english/surging-sparks/029|reverse')?.cardmarket).toEqual({
    product: 794286,
    alt: true,
  });
  expect(prices().get('pokemon/german/alpha/029|normal')?.cardmarket).toEqual({ product: 794286, alt: false });
  expect(print('german/alpha/029').refs).toEqual({ cardmarket: 794286 });
});

test('a set without a marketplace file has no prices, but all cards', async () => {
  const files = sampleFiles();
  delete files['marketplaces/japanese/beta.json'];
  files['marketplaces/english/alpha.json'] = { cards: 'changed' };
  await run(files);
  expect(count()).toBe(7);
  expect([...prices().keys()].filter((key) => !key.includes('/products/'))).toEqual([
    'pokemon/german/alpha/001|normal',
  ]);
});

test('a finish the import does not know keeps its English name', async () => {
  await run(sampleFiles());
  const labels = db.prepare('SELECT label FROM variant WHERE print_id = ? ORDER BY position').pluck();
  expect(labels.all(print('japanese/beta/001').id)).toEqual(['Normal', 'Meisterball-Muster', 'Star Dust Holo']);
});

test('the printed text is stored with German labels', async () => {
  await run(sampleFiles());
  const packed = db
    .prepare("SELECT t.* FROM card_text t JOIN card_set s ON s.id = t.set_id WHERE s.key = 'pokemon/english/alpha'")
    .raw()
    .get() as [number, Buffer];
  const texts = JSON.parse(gunzipSync(packed[1]).toString());
  expect(texts['pokemon/english/alpha/001'].facts).toContainEqual({ label: 'Schwäche', value: 'Feuer ×2' });
});

test('cards that moved are passed on, removed ones and variants are not', async () => {
  await run(sampleFiles());
  const moved = db.prepare("SELECT * FROM moved WHERE old_key NOT LIKE 'pokemon/products/%' ORDER BY 1");
  expect(moved.raw().all()).toEqual([
    ['pokemon/german/alpha/01', 'pokemon/german/alpha/001', 'pokemon'],
    ['pokemon/german/alpha/1b', 'pokemon/german/alpha/001', 'pokemon'],
  ]);
});

test('World Championship decks are reprints', async () => {
  const files = sampleFiles();
  const id = 'english/2025-world-championships-deck-alpha';
  files[`sets/${id}.json`] = { ...files['sets/english/alpha.json'], id };
  await run(files);
  expect(print(`${id}/001`)).toMatchObject({ reprint: 1 });
  expect(print('english/alpha/001')).toMatchObject({ reprint: 0 });
});

test('refuses a dataset of another major version', async () => {
  const files = sampleFiles();
  files['index.json'] = { version: '3.0.0' };
  await expect(run(files)).rejects.toThrow(
    'CardCorpus liefert die Kartendaten jetzt im Format 3.0.0. Kartei kennt nur Format 2 und braucht ein Update.',
  );
  files['index.json'] = { version: '2.7.1' };
  await run(files);
  expect(count()).toBe(7);
});

test('a single odd card is left out and reported', async () => {
  const files = sampleFiles();
  const cards = cardsOf(files, 'sets/english/alpha.json');
  for (let i = 100; i < 500; i++) cards.push({ ...cards[0], id: String(i) });
  cards.push({ ...cards[0], id: 'no-variants', variants: [] });
  cards.push({ ...cards[0] });
  expect(await run(files)).toContain('2 unlesbare Karten im Datensatz von CardCorpus wurden ausgelassen.');
  expect(count()).toBe(407);
});

test('many odd cards mean that the format changed, and the old catalogue stays', async () => {
  await run(sampleFiles());
  const files = sampleFiles();
  cardsOf(files, 'sets/japanese/beta.json')[0]!.variants = 'changed';
  await expect(run(files)).rejects.toThrow('1 von 7 Karten im Datensatz von CardCorpus sind unlesbar.');
  expect(count()).toBe(7);
});

test('says which file has another format', async () => {
  const files = sampleFiles();
  files['vocabulary.json'] = { finish: [] };
  await expect(run(files)).rejects.toThrow(
    'Die Datei vocabulary.json im Datensatz von CardCorpus hat ein unerwartetes Format.',
  );
});

test('a cancelled import leaves the old catalogue', async () => {
  await run(sampleFiles());
  const cancel = new AbortController();
  const source = sampleSource(dir, { signal: cancel.signal });
  await expect(
    importCatalog(db, 'pokemon', 1, (out) =>
      catalog.load(source, {
        ...out,
        set: (set) => {
          out.set(set);
          cancel.abort(new Error('stopped'));
        },
      }),
    ),
  ).rejects.toThrow('stopped');
  expect(count()).toBe(7);
});

test('an import whose process is killed leaves the old catalogue', async () => {
  await run(sampleFiles());
  writeFileSync(path.join(dir, 'dataset.zip'), sampleZip());
  const url = (file: string) => JSON.stringify(pathToFileURL(path.resolve(import.meta.dirname, file)).href);
  const script = path.join(dir, 'killed.mjs');
  writeFileSync(
    script,
    `import { importCatalog } from ${url('../../server/db/catalog-writer.ts')};
     import { openCatalogDb } from ${url('../../server/db/open.ts')};
     import { catalog } from ${url('./catalog.ts')};
     const answers = ${JSON.stringify(shopAnswers())};
     const source = {
       signal: new AbortController().signal,
       text: async () => '${SUM}  cardcorpus-dataset.zip',
       json: async (url) => answers[url],
       download: async () => ${JSON.stringify(path.join(dir, 'dataset.zip'))},
       progress: () => {},
       note: () => {},
       incomplete: () => {},
     };
     let prints = 0;
     await importCatalog(openCatalogDb(${JSON.stringify(path.join(dir, 'catalog.db'))}), 'pokemon', 1, (out) =>
       catalog.load(source, { ...out, print: (print) => {
         out.print(print);
         if (++prints === 3) { console.log('three'); process.kill(process.pid, 'SIGKILL'); }
       } }));
     console.log('finished');`,
  );
  const { stdout } = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  expect(stdout.trim()).toBe('three');
  expect(count()).toBe(7);
  expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
  await run(sampleFiles());
  expect(count()).toBe(7);
});

test('the version changes with the checksum of the release and with the list of products', async () => {
  const release = `${'0'.repeat(64)}  other.zip\n${SUM.toUpperCase()}  cardcorpus-dataset.zip\r\n`;
  const versionOf = (sums: string, shops = sampleShops()) =>
    catalog.version(fakeSource({ ...shopAnswers(shops), [`${RELEASE}/SHA256SUMS`]: sums }));
  const version = await versionOf(release);
  expect(version).toContain(SUM);
  expect(await versionOf(release)).toBe(version);
  expect(await versionOf(release.replaceAll('AB', 'CD'))).not.toBe(version);
  const more = sampleShops();
  more.sealed.push({ id: 5003, name: 'Alpha Booster', category: 'Pokémon Booster', expansion: 10 });
  expect(await versionOf(release, more)).not.toBe(version);
  await expect(versionOf('<html>Not found</html>')).rejects.toThrow(
    'CardCorpus nennt keine Prüfsumme für den Datensatz.',
  );
});

test('addresses of pictures and the product page', () => {
  const ref = 'ab'.repeat(16);
  expect(pokemon.imageUrl(ref, 480)).toBe(`https://img.cardcorpus.com/s1/480/${ref}.avif`);
  expect(pokemon.imageUrl('../secret', 480)).toBeNull();
  expect(pokemon.cardLinks({ key: 'k', name: 'n', refs: { cardmarket: 5 } })).toEqual([
    { label: 'Cardmarket', url: 'https://www.cardmarket.com/de/Pokemon/Products?idProduct=5' },
  ]);
  expect(pokemon.cardLinks({ key: 'k', name: 'n', refs: {} })).toEqual([]);
});

test('the picture and the links of a product', () => {
  expect(pokemon.imageUrl('655001', 480)).toBe('https://tcgplayer-cdn.tcgplayer.com/product/655001_in_1000x1000.jpg');
  expect(pokemon.cardLinks({ key: 'k', name: 'n', refs: { cardmarket: 5001, tcgplayer: 655001 } })).toEqual([
    { label: 'Cardmarket', url: 'https://www.cardmarket.com/de/Pokemon/Products?idProduct=5001' },
    { label: 'TCGplayer', url: 'https://www.tcgplayer.com/product/655001' },
  ]);
});
