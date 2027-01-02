import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { importCatalog, readPriceRefs } from '#server/db/catalog-writer.ts';
import { type Db, openCatalogDb } from '#server/db/open.ts';
import { catalog } from './catalog.ts';
import { germanNames } from './names.ts';
import { germanProduct } from './product-names.ts';
import { type SampleShops, sampleFiles, sampleShops, sampleSource, shopAnswers } from './testing.ts';

let dir: string;
let db: Db;

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-produkte-'));
  db = openCatalogDb(path.join(dir, 'catalog.db'));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true });
});

/** Runs a real import after the one before and returns the messages for the owner, and those about what is missing. */
const run = async (
  shops: SampleShops = sampleShops(),
  { files = sampleFiles(), without = '' }: { files?: ReturnType<typeof sampleFiles>; without?: string } = {},
): Promise<{ notes: string[]; gaps: string[] }> => {
  const answers = Object.entries(shopAnswers(shops)).filter(([url]) => !without || !url.includes(without));
  const source = sampleSource(dir, {
    files,
    shops: Object.fromEntries(answers),
    previous: readPriceRefs(db, 'pokemon'),
  });
  await importCatalog(db, 'pokemon', 1, (out) => catalog.load(source, out));
  const { notes, gaps } = source;
  return { notes, gaps };
};

const product = (key: string): Record<string, unknown> => {
  const row = db
    .prepare(
      `SELECT p.name, p.name_alt, p.product, p.langs, p.card_group, p.image, p.refs, s.key AS set_key
       FROM print p JOIN card_set s ON s.id = p.set_id WHERE p.key = ? AND p.product IS NOT NULL`,
    )
    .get(`pokemon/products/${key}`) as Record<string, string> | undefined;
  return row ? { ...row, refs: JSON.parse(row.refs!) } : {};
};
/** The languages a product has, each with its set. */
const places = (id: number): Record<string, unknown> =>
  Object.fromEntries(
    db
      .prepare(
        `SELECT p.langs, s.key FROM print p JOIN card_set s ON s.id = p.set_id WHERE p.card_group = ? ORDER BY p.langs`,
      )
      .raw()
      .all(`product-${id}`)
      .map((row) => {
        const [lang, set] = row as [string, string];
        return [lang, set.replace('pokemon/', '')];
      }),
  );
const set = (key: string) =>
  db.prepare('SELECT lang, name, name_alt, series, released FROM card_set WHERE key = ?').get(`pokemon/${key}`);
const search = (text: string) =>
  db
    .prepare('SELECT p.key FROM search JOIN print p ON p.id = search.rowid WHERE search MATCH ? ORDER BY p.key')
    .pluck()
    .all(text);

/** The sample with a set of its own for an expansion, in the given catalogues. */
const withSet = (name: string, expansion: number, catalogs: Record<string, string>) => {
  const files = sampleFiles();
  for (const [catalogName, lang] of Object.entries(catalogs)) {
    const id = `${catalogName}/${name.toLowerCase()}`;
    const like = files['sets/english/alpha.json'] as { cards: Record<string, unknown>[] };
    files[`sets/${id}.json`] = {
      ...like,
      id,
      name: lang === 'de' ? `${name} auf Deutsch` : name,
      englishName: name,
      language: lang,
      cards: [{ ...like.cards[0], language: lang }],
    };
    const linked = { cardmarket: { product: expansion * 100 } };
    files[`marketplaces/${id}.json`] = {
      cards: { '001': { cardmarket: [expansion * 100], variants: { normal: linked } } },
    };
  }
  return files;
};

test('a product is there once in every language of its set', async () => {
  expect(await run()).toEqual({ notes: [], gaps: [] });
  expect(places(5001)).toEqual({ de: 'german/alpha', en: 'english/alpha' });
  expect(product('5001/de')).toMatchObject({
    name: 'Erste Ordnung Top-Trainer-Box',
    name_alt: null,
    product: 'etb',
    refs: { cardmarket: 5001, tcgplayer: 655001 },
  });
  expect(product('5001/en')).toMatchObject({
    name: 'Alpha Elite Trainer Box',
    name_alt: 'Erste Ordnung Top-Trainer-Box',
    image: '655001',
  });
  const prices = readPriceRefs(db, 'pokemon');
  expect(prices.get('pokemon/products/5001/de|product')).toEqual({
    cardmarket: { product: 5001, alt: false },
    tcgplayer: { product: 655001, sub: 'Normal' },
  });
});

test('a Japanese product keeps the English name of its set', async () => {
  await run();
  expect(places(5002)).toEqual({ ja: 'japanese/beta' });
  expect(product('5002/ja')).toMatchObject({ name: 'Beta Booster Box', name_alt: 'Beta Display', image: null });
});

test('both names and the usual short forms find a product', async () => {
  await run();
  const both = ['pokemon/products/5001/de', 'pokemon/products/5001/en'];
  expect(search('"alpha" "elite" "trainer"')).toEqual(both);
  expect(search('"erste" "ordnung" "ttb"')).toEqual(both);
});

test('an announced set is there with its products, and they move into the real one', async () => {
  const shops = sampleShops();
  shops.sealed.push(
    { id: 5010, name: 'Gamma Booster Box', category: 'Pokémon Display', expansion: 30 },
    { id: 5011, name: 'Gamma Elite Trainer Box', category: 'Pokémon Elite Trainer Boxes', expansion: 30 },
    { id: 5012, name: 'Gamma: Spinarak 3-Pack Blister', category: 'Pokémon Blisters', expansion: 30 },
  );
  shops.groups.push({ category: 3, id: 10, name: 'ME02: Gamma', released: '2026-06-05', items: [] });
  await run(shops);
  const announced = 'products/gamma-mega-entwicklung';
  expect(places(5010)).toEqual({ de: `${announced}/de`, en: `${announced}/en` });
  expect(set(`${announced}/de`)).toEqual({
    lang: 'de',
    name: 'Gamma',
    name_alt: null,
    series: 'Mega-Entwicklung',
    released: '2026-06-05',
  });
  expect(product('5012/de')).toMatchObject({ name: 'Gamma: Webarak 3er-Blister' });

  // The set is in the catalogue before anybody has linked its cards with Cardmarket.
  await run(shops, { files: withSet('Gamma', 99, { english: 'en' }) });
  expect(places(5010)).toEqual({ de: `${announced}/de`, en: 'english/gamma' });

  // The German cards come later. Whoever has a German display must not lose it meanwhile.
  shops.singles.push([3000, 30]);
  await run(shops, { files: withSet('Gamma', 30, { english: 'en' }) });
  expect(places(5010)).toEqual({ de: `${announced}/de`, en: 'english/gamma' });

  await run(shops, { files: withSet('Gamma', 30, { english: 'en', german: 'de' }) });
  expect(places(5010)).toEqual({ de: 'german/gamma', en: 'english/gamma' });
  expect(product('5010/de')).toMatchObject({ name: 'Gamma auf Deutsch Display' });
  expect(set(`${announced}/de`)).toBeUndefined();
  // That is how a saved report about the announced set finds the real one, see followMovedSets.
  const moved = db.prepare('SELECT old_key, new_key FROM moved WHERE old_key LIKE ? ORDER BY old_key').raw();
  expect(moved.all(`pokemon/${announced}/%`)).toEqual([
    [`pokemon/${announced}/de/5010`, 'pokemon/products/5010/de'],
    [`pokemon/${announced}/en/5010`, 'pokemon/products/5010/en'],
  ]);
});

test('TCGplayer and the code of a Chinese set tell the language of a new one', async () => {
  const shops = sampleShops();
  shops.sealed.push(
    { id: 5020, name: 'Delta Booster', category: 'Pokémon Booster', expansion: 40 },
    { id: 5021, name: 'CSV9.5C: Epsilon Jumbo Booster Box', category: 'Pokémon Display', expansion: 41 },
    { id: 5022, name: 'Zeta Indonesian Booster', category: 'Pokémon Booster', expansion: 42 },
  );
  shops.groups.push({ category: 85, id: 11, name: 'M8: Delta', items: [] });
  await run(shops);
  expect(places(5020)).toEqual({ ja: 'products/delta-original-series/ja' });
  expect(places(5021)).toEqual({ 'zh-Hans': 'products/epsilon/zh-Hans' });
  expect(places(5022)).toEqual({ id: 'products/zeta/id', th: 'products/zeta/th' });

  // The cards know better than any guess, so Delta does not stay a Japanese set.
  shops.singles.push([4000, 40]);
  await run(shops, { files: withSet('Delta', 40, { english: 'en' }) });
  expect(places(5020)).toEqual({ en: 'english/delta' });
});

test('a set whose cards nobody has linked is found by its name', async () => {
  const files = sampleFiles();
  delete files['marketplaces/japanese/beta.json'];
  await run(sampleShops(), { files });
  expect(places(5002)).toEqual({ ja: 'japanese/beta' });
});

test('products without a set of their own are together in the newest series', async () => {
  const shops = sampleShops();
  shops.sealed.push(
    { id: 5030, name: 'Mega Lucario ex Box', expansion: 50 },
    { id: 5031, name: 'Spinarak ex Battle Deck & 2 Booster Bundle', expansion: 50 },
    { id: 5032, name: 'Mega Spinarak ex Tin', category: 'Pokémon Tins', expansion: 50 },
    // Cardmarket's own number for everything that belongs to no set.
    { id: 5033, name: 'Fennekin Box', expansion: 1645 },
  );
  await run(shops);
  expect(places(5030).de).toBe('products/sonderprodukte-mega-entwicklung/de');
  expect(set('products/sonderprodukte-mega-entwicklung/de')).toMatchObject({
    name: 'Sonderprodukte',
    series: 'Mega-Entwicklung',
    released: null,
  });
  expect(Object.keys(places(5033))).toEqual(['de', 'en', 'es', 'fr', 'it', 'pt']);
  expect(set('products/sonderprodukte/de')).toMatchObject({ name: 'Sonderprodukte', series: null });
});

test('of several sets with cards of one expansion the product takes the one it is named after', async () => {
  const files = sampleFiles();
  const decks = { one: 'Blaziken Tech', two: 'Magma Spirit' };
  for (const [key, name] of Object.entries(decks)) {
    const id = `english/2004-world-championships-deck-${key}`;
    files[`sets/${id}.json`] = {
      ...files['sets/english/alpha.json'],
      id,
      name: `2004 World Championships Deck: ${name}`,
      englishName: `2004 World Championships Deck: ${name}`,
    };
    files[`marketplaces/${id}.json`] = { cards: { '001': { cardmarket: [6000], variants: {} } } };
  }
  const shops = sampleShops();
  shops.singles.push([6000, 60]);
  shops.sealed.push({ id: 5040, name: 'WCD 2004: Magma Spirit Deck', category: 'Pokémon Theme Decks', expansion: 60 });
  shops.sealed.push({ id: 5041, name: 'WCD 2004: Blaziken Tech', category: 'Pokémon Theme Decks', expansion: 60 });
  await run(shops, { files });
  expect(places(5040)).toEqual({ en: 'english/2004-world-championships-deck-two' });
  expect(places(5041)).toEqual({ en: 'english/2004-world-championships-deck-one' });
  // Nobody translates the names of these decks.
  expect(product('5040/en')).toMatchObject({ name: 'WCD 2004: Magma Spirit Deck', name_alt: null });
});

/** Alpha with five more cards that both shops sell. */
const wellLinked = () => {
  const files = sampleFiles();
  const shops = sampleShops();
  const { cards } = files['sets/english/alpha.json'] as { cards: Record<string, unknown>[] };
  const market = files['marketplaces/english/alpha.json']!.cards as Record<string, unknown>;
  for (let i = 1; i <= 5; i++) {
    cards.push({ ...cards[0], id: `10${i}` });
    const variant = { cardmarket: { product: 100 + i }, tcgplayer: { product: 900 + i, subtype: 'normal' } };
    market[`10${i}`] = { cardmarket: [100 + i], variants: { normal: variant } };
    shops.singles.push([100 + i, 10]);
    shops.groups[0]!.items.push({ id: 900 + i, name: 'Spinarak', number: `10${i}/003` });
  }
  return { files, shops };
};

test('the set tells which offer is meant when one shop leaves its name out', async () => {
  const { files, shops } = wellLinked();
  shops.sealed.push({ id: 5050, name: 'Spinarak 3-Pack Blister', category: 'Pokémon Blisters', expansion: 10 });
  shops.sealed.push({ id: 5051, name: 'Alpha Booster Bundle', category: 'Pokémon Display', expansion: 10 });
  shops.groups[0]!.items.push(
    { id: 655050, name: 'Alpha 3 Pack Blister [Spinarak]' },
    { id: 655051, name: 'Alpha Booster Bundle', images: 0 },
    { id: 655052, name: 'Code Card - Alpha Booster Bundle' },
  );
  await run(shops, { files });
  expect(product('5050/de')).toMatchObject({ image: '655050', refs: { cardmarket: 5050, tcgplayer: 655050 } });
  // An offer without a picture is no reason to link it, and a code card is not the product.
  expect(product('5051/de')).toMatchObject({ image: null, refs: { cardmarket: 5051 } });
});

test('without TCGplayer the products still come, and known pictures stay', async () => {
  await run();
  const shops = sampleShops();
  shops.sealed.push({ id: 5003, name: 'Alpha Booster', category: 'Pokémon Booster', expansion: 10 });
  expect(await run(shops, { without: 'tcgcsv' })).toEqual({
    notes: [],
    gaps: ['TCGplayer war nicht erreichbar. Neue Produkte haben noch kein Bild.'],
  });
  expect(product('5001/en')).toMatchObject({ image: '655001', refs: { cardmarket: 5001, tcgplayer: 655001 } });
  expect(readPriceRefs(db, 'pokemon').get('pokemon/products/5001/en|product')?.tcgplayer).toEqual({
    product: 655001,
    sub: 'Normal',
  });
  expect(product('5003/de')).toMatchObject({ name: 'Erste Ordnung Booster', image: null, refs: { cardmarket: 5003 } });
});

test('a group TCGplayer has just dropped takes no picture from the others', async () => {
  const shops = sampleShops();
  shops.groups.push({ category: 3, id: 8, name: 'Gone', items: [] });
  expect(await run(shops, { without: '/3/8/products' })).toEqual({ notes: [], gaps: [] });
  expect(product('5001/en')).toMatchObject({ image: '655001' });
});

test.each(['products_nonsingles', 'products_singles', 'price_guide'])(
  'without %s the import fails and everything stays',
  async (without) => {
    await run();
    const everything = () => db.prepare('SELECT key, name FROM print ORDER BY key').all();
    const before = everything();
    await expect(run(sampleShops(), { without })).rejects.toThrow('downloads.s3.cardmarket.com');
    expect(everything()).toEqual(before);
  },
);

test('a product Cardmarket no longer lists goes', async () => {
  const shops = sampleShops();
  for (let id = 5100; id < 5110; id++) {
    shops.sealed.push({ id, name: `Alpha: Nr. ${id} Tin`, category: 'Pokémon Tins', expansion: 10 });
  }
  await run(shops);
  shops.sealed.pop();
  await run(shops);
  expect(places(5108)).toEqual({ de: 'german/alpha', en: 'english/alpha' });
  expect(places(5109)).toEqual({});
});

const names = germanNames(
  {
    species: [
      { dex: 6, name: 'Charizard', names: { de: 'Glurak' } },
      { dex: 133, name: 'Eevee', names: { de: 'Evoli' } },
      { dex: 448, name: 'Lucario', names: { de: 'Lucario' } },
    ],
  },
  {
    cards: [
      { name: 'Glurak-ex', englishName: 'Charizard ex', language: 'de' },
      { name: 'Mega-Lucario-ex', englishName: 'Mega Lucario ex', language: 'de' },
      { name: 'Evoli-GX', englishName: 'Eevee-GX', language: 'de' },
      { name: 'Enigmara', englishName: 'Iono', language: 'de' },
    ],
  },
);
const german = (english: string): string | null => {
  const { name, isWhole } = germanProduct(english, 'Obsidian Flames', 'Obsidianflammen', names);
  return isWhole ? name : null;
};

test.each([
  ['Obsidian Flames Booster Box', 'Obsidianflammen Display'],
  ['Obsidian Flames Booster Box (18 Boosters)', 'Obsidianflammen Display (18 Booster)'],
  ['Obsidian Flames Booster', 'Obsidianflammen Booster'],
  ['Obsidian Flames Booster Bundle', 'Obsidianflammen Boosterbundle'],
  ['Obsidian Flames Booster Bundle Display', 'Obsidianflammen Boosterbundle-Display'],
  ['Obsidian Flames Elite Trainer Box', 'Obsidianflammen Top-Trainer-Box'],
  ['Obsidian Flames Pokémon Center Elite Trainer Box', 'Obsidianflammen Pokémon-Center-Top-Trainer-Box'],
  ['Obsidian Flames 6 Booster Box Case', 'Obsidianflammen Case (6 Displays)'],
  ['Obsidian Flames 10 Elite Trainer Box Case', 'Obsidianflammen Case (10 Top-Trainer-Boxen)'],
  ['Obsidian Flames Booster Box Case', 'Obsidianflammen Display-Case'],
  ['Obsidian Flames Build & Battle Box', 'Obsidianflammen Build & Battle Box'],
  ['Empty Obsidian Flames Elite Trainer Box', 'Obsidianflammen Top-Trainer-Box (leer)'],
  ['Obsidian Flames: Eevee 3-Pack Blister', 'Obsidianflammen: Evoli 3er-Blister'],
  ['Obsidian Flames: Charizard Mini Tin', 'Obsidianflammen: Glurak-Mini-Tin-Box'],
  ['Obsidian Flames Fun Pack (3 Cards)', 'Obsidianflammen Fun Pack (3 Karten)'],
  ['Obsidian Flames: Eevee Stage 1 Blister', 'Obsidianflammen: Evoli-Phase-1-Blister'],
  ['Obsidian Flames: Charizard GX Tin', 'Obsidianflammen: Glurak-GX-Tin-Box'],
  ['Obsidian Flames Tins: Charizard ex Tin', 'Obsidianflammen Tin-Boxen: Glurak-ex-Tin-Box'],
  ['Obsidian Flames: Mega Lucario Elite Trainer Box', 'Obsidianflammen: Mega-Lucario-Top-Trainer-Box'],
  ['Obsidian Flames Elite Trainer Box Plus [SEGV]', 'Obsidianflammen Top-Trainer-Box Plus [SEGV]'],
  ['Obsidian Flames: Empty Elite Trainer Box', 'Obsidianflammen: Top-Trainer-Box (leer)'],
  ['Obsidian Flames Mini Tins: Eevee Empty Tin', 'Obsidianflammen Mini-Tin-Boxen: Evoli-Tin-Box (leer)'],
  ['Obsidian Flames: Eevee and Charizard Collector’s Pin Box', 'Obsidianflammen: Evoli und Glurak-Sammler-Pin Box'],
  ['Obsidian Flames Poké Ball Tin', 'Obsidianflammen Pokéball-Tin-Box'],
  ['Obsidian Flames Poster Collection Display', 'Obsidianflammen Poster-Kollektion-Display'],
  ['Obsidian Flames Dollar Tree Booster (3 Cards)', 'Obsidianflammen Dollar Tree Booster (3 Karten)'],
])('%s is %s', (english, expected) => {
  expect(german(english)).toBe(expected);
});

test.each([
  ['XY Booster Box', 'XY Base Set', 'XY', 'XY Display'],
  ['Mega Evolution Booster Box', 'Mega Evolution Base Set', 'Mega-Entwicklung', 'Mega-Entwicklung Display'],
  ['Base Set Booster', 'Base Set', 'Grundset', 'Grundset Booster'],
  ['Pokémon GO Booster', 'Pokemon Go', 'Pokémon GO', 'Pokémon GO Booster'],
  ['Champion’s Path Booster', "Champion's Path", 'Weg des Champs', 'Weg des Champs Booster'],
])('the shop and the catalogue write a set differently: %s', (english, set, germanSet, expected) => {
  expect(germanProduct(english, set, germanSet, names)).toEqual({ name: expected, isWhole: true });
});

test.each([
  ['Charizard ex Box', 'Glurak-ex-Box'],
  ['Charizard ex Premium Collection', 'Glurak-ex-Premium-Kollektion'],
  ['Mega Lucario ex League Battle Deck', 'Mega-Lucario-ex-Liga-Kampfdeck'],
  ['Iono Premium Tournament Collection (US Version)', 'Enigmara-Premium-Turnierkollektion (US-Version)'],
])('without a set %s is %s', (english, expected) => {
  expect(germanProduct(english, null, null, names)).toEqual({ name: expected, isWhole: true });
});

test('the names of other sets and of series are translated as well', () => {
  const sets = new Map([
    ['sword & shield', 'Schwert & Schild'],
    ['black bolt', 'Schwarze Blitze'],
    ['white flare', 'Weiße Flammen'],
  ]);
  const inGerman = (english: string) => germanProduct(english, null, null, names, sets).name;
  expect(inGerman('Sword & Shield Ultra-Premium Collection - Charizard')).toBe(
    'Schwert & Schild Ultra-Premium-Kollektion - Glurak',
  );
  expect(inGerman('Black Bolt & White Flare: Booster')).toBe('Schwarze Blitze & Weiße Flammen: Booster');
  // Further behind it is only the name of a deck.
  expect(inGerman('Sword & Shield: White Flare Theme Deck')).toBe('Schwert & Schild: White Flare Themendeck');
});

test('the import knows the German names of all sets', async () => {
  const shops = sampleShops();
  shops.sealed.push({ id: 5011, name: 'Alpha Special Collection', expansion: 1645 });
  await run(shops);
  expect(product('5011/de')).toMatchObject({ name: 'Erste Ordnung Spezial-Kollektion' });
});

test.each([
  ['Mewtwo ex Premium Collection', 'an unknown Pokémon'],
  ['World Championships Deck 2019', 'the name of a deck'],
  ['Obsidian Flames Mystery Box', 'a word nobody has translated'],
  ['Kalos Power Tins: Charizard Tin', 'a series of tins'],
])('%s stays English because of %s', (english) => {
  expect(german(english)).toBeNull();
});

test('a name that stays English can be found by what is German in it', async () => {
  const shops = sampleShops();
  shops.sealed.push({ id: 5010, name: 'Kalos Power Tins: Charizard Tin', expansion: 10 });
  await run(shops);
  expect(product('5010/de')).toMatchObject({ name: 'Kalos Power Tins: Charizard Tin', name_alt: null });
  expect(search('"glurak" "tin"')).toContain('pokemon/products/5010/de');
  expect(search('"charizard" "tin"')).toContain('pokemon/products/5010/de');
});
