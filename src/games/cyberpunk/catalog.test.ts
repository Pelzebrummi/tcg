import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { importCatalog, readPriceRefs } from '#server/db/catalog-writer.ts';
import { type Db, openCatalogDb } from '#server/db/open.ts';
import { fakeSource } from '../lib/testing.ts';
import type { PriceRef } from '../types.ts';
import { catalog } from './catalog.ts';

// Group and expansion numbers are the real ones from sets.json; all cards are made up.
const BETA = 24845;
const RETAIL = 24855;

interface Card {
  id: number;
  number?: string;
  name: string;
  rarity?: string;
  type?: string;
  usd?: number;
  more?: Record<string, string>;
}
interface Product {
  id: number;
  name: string;
  expansion?: number;
  eur?: number;
  plain?: number;
}

const card = ({ id, number, name, rarity = 'C', type = 'Unit', more = {} }: Card) => ({
  productId: id,
  name,
  imageCount: 1,
  extendedData: Object.entries(number ? { Number: number, Rarity: rarity, CardType: type, ...more } : {}).map(
    ([key, value]) => ({ name: key, value }),
  ),
});
const envelope = (results: unknown[]) => ({ success: true, errors: [], results });

const source = (groups: Record<number, Card[]>, products: Product[], previous?: Map<string, PriceRef>) => {
  const answers: Record<string, unknown> = {
    'https://tcgcsv.com/tcgplayer/92/groups': envelope(
      Object.keys(groups).map((id) => ({
        groupId: Number(id),
        name: `Group ${id}`,
        abbreviation: '',
        publishedOn: '2026-09-10T00:00:00',
      })),
    ),
    'https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_23.json': {
      version: 1,
      products: products.map((p) => ({ idProduct: p.id, name: p.name, idExpansion: p.expansion ?? 6714 })),
    },
    'https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_23.json': {
      version: 1,
      priceGuides: products.map((p) => ({ idProduct: p.id, trend: p.plain ?? 0, 'trend-foil': p.eur ?? 0 })),
    },
  };
  for (const [id, cards] of Object.entries(groups)) {
    answers[`https://tcgcsv.com/tcgplayer/92/${id}/products`] = envelope(cards.map(card));
    answers[`https://tcgcsv.com/tcgplayer/92/${id}/prices`] = envelope(
      cards
        .filter((c) => c.usd)
        .map((c) => ({
          productId: c.id,
          marketPrice: c.usd,
          subTypeName: ['C', 'UC'].includes(c.rarity ?? 'C') ? 'Normal' : 'Foil',
        })),
    );
  }
  return fakeSource(answers, previous);
};

let db: Db;
beforeEach(() => {
  db = openCatalogDb(':memory:');
});
afterEach(() => {
  db.close();
});

/** Imports like the background job does and returns what the owner would be told. */
const run = async (groups: Record<number, Card[]>, products: Product[]) => {
  const io = source(groups, products, readPriceRefs(db, 'cyberpunk'));
  await importCatalog(db, 'cyberpunk', 1, (out) => catalog.load(io, out));
  return io.notes;
};
const prints = () =>
  db
    .prepare(
      `SELECT p.*, s.key AS set_key, s.name AS set_name, s.code, s.series, s.released, v.key AS variant, v.label, v.finish,
         v.stamp, v.cm_product, v.cm_sub, v.tcg_product, v.tcg_sub
       FROM print p JOIN card_set s ON s.id = p.set_id JOIN variant v ON v.print_id = p.id ORDER BY p.id`,
    )
    .all() as Record<string, string | number | null>[];
const print = (key: string) => prints().find((row) => row.key === key);
const market = () => Object.fromEntries(prints().map((row) => [row.key, row.cm_product]));

const kestrel: Card[] = [
  {
    id: 2,
    number: 'B168',
    name: 'Kestrel - Last Call (ILegend)',
    rarity: 'IL',
    type: 'Legend',
    usd: 900,
    more: { Cost: '0' },
  },
  { id: 1, number: 'B001', name: 'Kestrel - Last Call (Epic)', rarity: 'E', type: 'Legend', usd: 2 },
  { id: 3, number: 'B002', name: 'Moth', usd: 0.2 },
  { id: 4, name: 'Booster Box', usd: 200 },
];
const kestrelMarket: Product[] = [
  { id: 13, name: 'Kestrel - Last Call', eur: 800 },
  { id: 12, name: 'Moth', plain: 0.1 },
  { id: 11, name: 'Kestrel - Last Call', eur: 1.5 },
];

describe('a print', () => {
  test('of the beta run gets its key, printed number, set and price sources', async () => {
    expect(await run({ [BETA]: kestrel }, kestrelMarket)).toEqual([]);
    expect(prints()).toHaveLength(3);
    const iconic = print('cyberpunk/MS01-WNC/beta/168')!;
    expect(iconic).toMatchObject({
      name: 'Kestrel - Last Call',
      number: 'β168',
      set_key: 'cyberpunk/MS01-WNC/beta',
      set_name: 'Welcome to Night City (Beta)',
      code: 'MS01',
      series: 'Block A',
      released: '2026-09-10',
      langs: 'en',
      rarity: 'Iconic Legend',
      category: 'legend',
      image: '2',
      label: 'Foil',
      finish: 'foil',
      cm_product: 13,
      cm_sub: 'alt',
      tcg_product: 2,
      tcg_sub: 'Foil',
    });
    expect(JSON.parse(iconic.attrs as string)).toEqual({ run: 'Beta' });
    expect(JSON.parse(iconic.refs as string)).toEqual({ tcgplayer: 2, cardmarket: 13 });
    expect(print('cyberpunk/MS01-WNC/beta/002')).toMatchObject({
      label: 'Normal',
      finish: 'non_foil',
      cm_product: 12,
      cm_sub: '',
      tcg_sub: 'Normal',
    });
    expect(db.prepare(`SELECT count(*) FROM search WHERE names MATCH '"last call"'`).pluck().get()).toBe(2);
  });

  test('of another run is the same game card in a group of its own languages', async () => {
    const retail = [{ id: 5, number: '001', name: 'Kestrel - Last call (Epic)', rarity: 'E' }];
    await run({ [BETA]: kestrel, [RETAIL]: retail }, kestrelMarket);
    const beta = print('cyberpunk/MS01-WNC/beta/001')!;
    const later = print('cyberpunk/MS01-WNC/retail/001')!;
    expect(later).toMatchObject({ number: '001', langs: 'en,fr', set_name: 'Welcome to Night City' });
    expect(later.card_group).toBe(beta.card_group);
    expect(later.card_group).not.toBe(print('cyberpunk/MS01-WNC/beta/002')!.card_group);
  });

  test('with a stamp shows it on the variant', async () => {
    await run({ 24884: [{ id: 9, number: '019', name: 'Moth (Brawl Champ)', rarity: 'NR' }] }, kestrelMarket);
    expect(print('cyberpunk/NCB01-WNC/promo/019')).toMatchObject({
      name: 'Moth',
      label: 'Foil · Brawl Champ',
      stamp: 'Brawl Champ',
    });
  });

  test('keeps its variant key when the finish becomes known later', async () => {
    const promo = (usd?: number) => ({ 24883: [{ id: 9, number: '001', name: 'Moth', rarity: 'NR', usd }] });
    await run(promo(), kestrelMarket);
    const before = prints()[0]!.variant;
    await run(promo(5), kestrelMarket);
    expect(prints()[0]!.variant).toBe(before);
  });

  test('goes where the curated table says, not where TCGplayer lists it', async () => {
    const mixed = { 24927: ['001', '005', '037'].map((number, i) => ({ id: i + 1, number, name: `Card ${number}` })) };
    await run(mixed, kestrelMarket);
    expect(
      prints()
        .map((row) => row.key)
        .sort(),
    ).toEqual(['cyberpunk/JDG-WNC/promo/001', 'cyberpunk/NCB01-WNC/promo/037', 'cyberpunk/NCS01-WNC/promo/005']);
  });

  test('is corrected by overrides.json', async () => {
    const previews = [
      { id: 739099, number: '057', name: 'Moth' },
      { id: 739100, number: '057', name: 'Kestrel' },
    ];
    await run({ 24982: previews, [RETAIL]: [{ id: 7, number: '018', name: 'Tetratonic Moth' }] }, kestrelMarket);
    expect(print('cyberpunk/MS02-BUR/retail/083')!.name).toBe('Kestrel');
    expect(print('cyberpunk/MS02-BUR/retail/057')!.name).toBe('Moth');
    expect(print('cyberpunk/MS01-WNC/retail/018')!.name).toBe('Tetratronic Moth');
  });

  test('has its text stored under its key', async () => {
    let texts: Record<string, unknown> = {};
    const io = source({ [BETA]: [{ ...kestrel[2]!, more: { Description: '[PLAY] Draw 1.' } }] }, kestrelMarket);
    await catalog.load(io, {
      set: () => {},
      print: () => {},
      moved: () => {},
      text: (_, cards) => {
        texts = cards;
      },
    });
    expect(texts['cyberpunk/MS01-WNC/beta/002']).toMatchObject({ blocks: [{ title: 'Play', text: 'Draw 1.' }] });
  });
});

describe('prices from Cardmarket', () => {
  test('are not taken from an expansion where two cards look swapped', async () => {
    const swapped = [{ ...kestrelMarket[0]!, id: 11 }, kestrelMarket[1]!, { ...kestrelMarket[2]!, id: 13 }];
    const notes = await run({ [BETA]: kestrel }, swapped);
    expect(Object.values(market())).toEqual([null, null, null]);
    expect(notes).toEqual([
      'Welcome to Night City (Beta): 3 Karten ohne Preis von Cardmarket. Die Preise von „Kestrel - Last Call“ (β001 und β168) wirken vertauscht.',
    ]);
    expect(print('cyberpunk/MS01-WNC/beta/168')!.tcg_product).toBe(2);
  });

  test('are not taken from an expansion that misses a product', async () => {
    const notes = await run({ [BETA]: kestrel }, kestrelMarket.slice(0, 2));
    expect(Object.values(market())).toEqual([null, null, null]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('Anzahl der Karten bei Cardmarket: 2, erwartet: 3.');
  });

  test('stay with their card when a later file breaks the order', async () => {
    await run({ [BETA]: kestrel }, kestrelMarket);
    const before = market();
    const later = [
      { ...kestrelMarket[0]!, eur: 1 },
      kestrelMarket[1]!,
      { ...kestrelMarket[2]!, eur: 700 },
      { id: 5, name: 'Moth', plain: 3 },
    ];
    expect(await run({ [BETA]: kestrel }, later)).toHaveLength(1);
    expect(market()).toEqual(before);
    // The product of Moth disappears, everything else stays.
    await run({ [BETA]: kestrel }, [kestrelMarket[0]!, kestrelMarket[2]!]);
    expect(market()).toEqual({ ...before, 'cyberpunk/MS01-WNC/beta/002': null });
  });

  test('count cards the catalogue lacks in a contiguous expansion', async () => {
    const products = Array.from({ length: 55 }, (_, i) => ({
      id: 100 + i,
      name: i === 39 ? 'Moth' : `Card ${i + 1}`,
      expansion: 6955,
    }));
    const cards = [{ id: 1, number: '040', name: 'Moth', rarity: 'NR' }];
    expect(await run({ 24883: cards }, products)).toEqual([]);
    expect(market()).toEqual({ 'cyberpunk/EOR01-WNC/promo/040': 139 });
  });

  test('follow the pairs checked by hand where the order does not hold', async () => {
    const promos = [
      { id: 1, number: '005', name: 'Rebecca - Having A Moment', rarity: 'NR' },
      { id: 2, number: '007', name: 'Rebecca - Having A Moment (007)', rarity: 'NR' },
    ];
    const listed = { id: 904772, name: 'Rebecca - Having a Moment', expansion: 6719 };
    expect(await run({ 24860: promos }, [listed])).toEqual([]);
    expect(market()).toEqual({ 'cyberpunk/PRM01/promo/005': 904772, 'cyberpunk/PRM01/promo/007': null });
    const notes = await run({ 24860: promos }, [listed, { id: 999999, name: 'Moth', expansion: 6719 }]);
    expect(notes).toEqual(['Set 1 Promos: Noch von Hand zuzuordnen: „Moth“ (Cardmarket 999999).']);
  });
});

test('a misspelling both markets share does not separate a card from its price', async () => {
  const cards = [{ id: 1, number: '018', name: 'Tetratonic Moth' }];
  expect(await run({ 24859: cards }, [{ id: 5, name: 'Tetratonic Moth', expansion: 6762 }])).toEqual([]);
  expect(print('cyberpunk/SD01-HEI/retail/018')).toMatchObject({ name: 'Tetratronic Moth', cm_product: 5 });
});

describe('something new at the sources', () => {
  test('an unknown group is imported without price and reported', async () => {
    const notes = await run(
      { [BETA]: kestrel, 25555: [{ id: 77, number: '001', name: 'Moth', usd: 4 }] },
      kestrelMarket,
    );
    expect(print('cyberpunk/group-25555/77')).toMatchObject({
      name: 'Moth',
      number: '001',
      set_name: 'Group 25555',
      cm_product: null,
      tcg_product: null,
      image: '77',
    });
    expect(notes).toEqual([
      'TCGplayer-Gruppe „Group 25555“ (25555): 1 Karte noch keinem Set zugeordnet und deshalb ohne Preis, zum Beispiel „Moth“.',
    ]);
  });

  test('cards of an unknown group move along once the group is in the table', async () => {
    await run({ [BETA]: kestrel }, kestrelMarket);
    const moved = db.prepare('SELECT new_key FROM moved WHERE old_key = ?').pluck();
    expect(moved.get(`cyberpunk/group-${BETA}/2`)).toBe('cyberpunk/MS01-WNC/beta/168');
  });

  test('an unknown expansion is reported, a known one without catalogue is not', async () => {
    const notes = await run({ [BETA]: kestrel }, [
      ...kestrelMarket,
      { id: 50, name: 'Moth - Ashes', expansion: 7999, eur: 220 },
      { id: 51, name: 'Kestrel', expansion: 6722 },
    ]);
    expect(notes).toEqual([
      'Cardmarket-Edition 7999 ist noch unbekannt: 1 Karte ohne Zuordnung, zum Beispiel „Moth - Ashes“.',
    ]);
  });

  test('two cards with the same number do not stop the import or take each other’s key', async () => {
    const twins = [
      { id: 21, number: '057', name: 'Moth' },
      { id: 22, number: '057', name: 'Kestrel' },
    ];
    const notes = await run({ [RETAIL]: twins }, kestrelMarket);
    expect(prints().map((row) => row.key)).toEqual([`cyberpunk/group-${RETAIL}/21`, `cyberpunk/group-${RETAIL}/22`]);
    expect(notes.join()).toContain('2 Karten');
  });

  test('a card that already has the number keeps it when a second one appears', async () => {
    const moth = { id: 21, number: '057', name: 'Moth' };
    await run({ [RETAIL]: [moth] }, kestrelMarket);
    await run({ [RETAIL]: [{ id: 20, number: '057', name: 'Kestrel' }, moth] }, kestrelMarket);
    expect(print('cyberpunk/MS01-WNC/retail/057')!.name).toBe('Moth');
    expect(print(`cyberpunk/group-${RETAIL}/20`)!.name).toBe('Kestrel');
  });

  test('an unknown rarity is kept as written and reported', async () => {
    const notes = await run({ [RETAIL]: [{ id: 30, number: '172', name: 'Moth', rarity: 'XX' }] }, kestrelMarket);
    expect(print('cyberpunk/MS01-WNC/retail/172')).toMatchObject({ rarity: 'XX', rarity_rank: 0 });
    expect(notes).toContain('Unbekannte Seltenheit „XX“, zum Beispiel bei „Moth“.');
  });
});

test('a failing source leaves the catalogue as it was', async () => {
  await run({ [BETA]: kestrel }, kestrelMarket);
  const io = fakeSource({ 'https://tcgcsv.com/tcgplayer/92/groups': envelope([{ groupId: BETA, name: 'X' }]) });
  await expect(importCatalog(db, 'cyberpunk', 1, (out) => catalog.load(io, out))).rejects.toThrow('404');
  expect(prints()).toHaveLength(3);
});
