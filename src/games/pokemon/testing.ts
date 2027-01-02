import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { fakeSource } from '../lib/testing.ts';
import type { PriceRef, SourceIo } from '../types.ts';

// A tiny invented dataset for the tests. Not imported by the app.

/** A zip file from its contents. */
export const zipOf = (files: Record<string, string>, compress = false): Buffer => {
  const bodies: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const body = compress ? deflateRawSync(raw) : raw;
    // The fields both headers share, from "version needed" to "extra field length".
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(0x0800, 2);
    shared.writeUInt16LE(compress ? 8 : 0, 4);
    shared.writeUInt32LE(crc32(raw), 10);
    shared.writeUInt32LE(body.length, 14);
    shared.writeUInt32LE(raw.length, 18);
    shared.writeUInt16LE(Buffer.byteLength(name), 22);
    const position = Buffer.alloc(14);
    position.writeUInt32LE(offset, 10);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), shared, Buffer.from(name), body]);
    directory.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00'), shared, position, Buffer.from(name)]));
    bodies.push(local);
    offset += local.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(directory.length, 4);
  end.writeUInt16LE(directory.length, 6);
  end.writeUInt32LE(index.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...bodies, index, Buffer.from('PK\x05\x06'), end]);
};

type Json = Record<string, unknown>;

const variant = (id: string, finish?: string, more: Json = {}): Json => ({ id, name: id, finish, ...more });

const card = (id: string, name: string, englishName: string, language: string, more: Json = {}): Json => ({
  id,
  name,
  englishName,
  language,
  number: { printed: `${id}/003`, short: id },
  rarity: 'Common',
  cardType: 'pokemon',
  species: [{ id: 167, name: 'Spinarak' }],
  picture: { front: { image: `${id}${language}`.padEnd(32, '0').replace(/[^0-9a-f]/g, 'a') } },
  variants: [variant('normal', 'non_holo')],
  defaultVariant: 'normal',
  ...more,
});

const set = (id: string, name: string, language: string, era: string, cards: Json[], more: Json = {}): Json => ({
  id,
  name,
  language,
  type: 'expansion',
  code: 'TST',
  era: { id: era, name: era.split('/')[1] },
  released: { date: '2026-03' },
  links: [],
  cards,
  ...more,
});

const label = (text: string) => ({ label: text, tell: text });
const lucario = { species: [{ id: 448, name: 'Lucario' }], rarity: 'Ultra Rare' };
const link = (set: string, id: string, via?: string) => ({ set, id, ...(via && { via }) });

/** The files of the dataset, without the folder. Every call gives a new copy that a test may change. */
export const sampleFiles = (): Record<string, Json> => ({
  'index.json': { version: '2.0.0' },
  'vocabulary.json': {
    finish: { non_holo: label('Non-Holo'), star_dust_holo: label('Star Dust Holo') },
    edition: {},
    stamp: {},
    material: {},
    errorState: {},
    rarity: { Common: { tier: 'common' }, 'Common (C)': { tier: 'common' }, 'Ultra Rare': { tier: 'ultra' } },
    rarityTier: { common: { rank: 0 }, ultra: { rank: 4 } },
  },
  'pokemon.json': {
    species: [
      { dex: 167, name: 'Spinarak', names: { de: 'Webarak', ja: 'イトマル' } },
      { dex: 448, name: 'Lucario', names: { de: 'Lucario', ja: 'ルカリオ' } },
      { dex: 6, name: 'Charizard', names: { de: 'Glurak', ja: 'リザードン' } },
    ],
  },
  'eras.json': {
    eras: [
      { id: 'german/mega-evolution', name: 'Mega-Entwicklung', englishName: 'Mega Evolution' },
      { id: 'german/original-series', name: 'Original Series' },
    ],
  },
  'sets/german.json': { sets: [{ id: 'german/alpha', name: 'Erste Ordnung', englishName: 'Alpha' }] },
  'cards/german.json': {
    cards: [
      { name: 'Webarak', englishName: 'Spinarak', language: 'de' },
      { name: 'Mega-Lucario ex', englishName: 'Mega Lucario ex', language: 'de' },
    ],
  },
  'ids/tcgdex.json': { cards: { en: { 'alp-001': { $kind: 'card', set: 'english/alpha', id: '001' } } } },
  'moved.json': {
    moved: [
      {
        from: { $kind: 'card', set: 'german/alpha', id: '01' },
        moved: { $kind: 'card', set: 'german/alpha', id: '001' },
      },
      {
        from: { $kind: 'card', set: 'german/alpha', id: '1b' },
        merged: { $kind: 'card', set: 'german/alpha', id: '001' },
      },
      { from: { $kind: 'card', set: 'german/alpha', id: 'x' }, removed: true },
      { from: { $kind: 'variant', set: 'german/alpha', card: '001', id: 'a' }, removed: true },
    ],
  },
  'paintings/aa.json': {
    id: 'aa',
    cards: [
      [
        link('english/alpha', '001'),
        link('german/alpha', '001'),
        link('japanese/beta', '001'),
        link('korean/beta', '001'),
      ],
    ],
    prints: {
      'english/alpha': { '001': { name: 'Spinarak', links: { counterparts: {} } } },
      'german/alpha': {
        '001': { name: 'Webarak', links: { counterparts: { english: link('english/alpha', '001') } } },
      },
      'japanese/beta': {
        '001': { name: 'イトマル', links: { counterparts: { german: link('german/alpha', '001') } } },
      },
      'korean/beta': {
        '001': {
          name: '페이검',
          links: { counterparts: { german: link('german/alpha', '001'), japanese: link('japanese/beta', '001') } },
        },
      },
    },
  },
  'sets/english/alpha.json': set('english/alpha', 'Alpha', 'en', 'english/mega-evolution', [
    card('001', 'Spinarak', 'Spinarak', 'en', {
      variants: [variant('normal', 'non_holo'), variant('reverse', 'reverse_holo')],
    }),
    card('002', 'Mega Lucario ex', 'Mega Lucario ex', 'en', { ...lucario, variants: [variant('normal', 'holo')] }),
  ]),
  'marketplaces/english/alpha.json': {
    cards: {
      '001': {
        cardmarket: [100],
        variants: {
          normal: { cardmarket: { product: 100 }, tcgplayer: { product: 900, subtype: 'normal' } },
          reverse: {
            cardmarket: { product: 100, reverseHolo: true },
            tcgplayer: { product: 900, subtype: 'reverse-holofoil' },
          },
        },
      },
    },
  },
  'text/english/alpha.json': {
    cards: [
      {
        id: '001',
        text: {
          kind: 'pokemon',
          stage: 'Basic',
          hp: 50,
          types: ['Grass'],
          attacks: [{ name: 'Sting', cost: ['Grass'], damage: '10', text: null }],
          weakness: [{ type: 'Fire', value: '×2' }],
          retreat: 1,
        },
      },
    ],
  },
  'sets/german/alpha.json': set(
    'german/alpha',
    'Erste Ordnung',
    'de',
    'german/mega-evolution',
    [
      card('001', 'Webarak', 'Spinarak', 'de', {
        variants: [variant('normal', 'non_holo'), variant('reverse', 'reverse_holo')],
      }),
    ],
    { englishName: 'Alpha' },
  ),
  'marketplaces/german/alpha.json': {
    cards: { '001': { cardmarket: [100], variants: { normal: { cardmarket: { product: 100 } } } } },
  },
  'sets/japanese/beta.json': set(
    'japanese/beta',
    'ベータ',
    'ja',
    'japanese/original-era',
    [
      card('001', 'イトマル', 'Spinarak', 'ja', {
        rarity: 'Common (C)',
        variants: [variant('normal', 'non_holo'), variant('master', 'master_ball'), variant('dust', 'star_dust_holo')],
      }),
      card('002', 'メガルカリオex', 'Mega Lucario ex', 'ja', lucario),
      card('003', 'わるいリザードン', 'Shadow Lizard', 'ja', { species: [{ id: 6, name: 'Charizard' }] }),
    ],
    { englishName: 'Beta', links: [{ $kind: 'set', id: 'german/alpha', catalog: 'german', relation: 'equivalent' }] },
  ),
  'marketplaces/japanese/beta.json': {
    cards: {
      '001': {
        cardmarket: [200, 201],
        variants: { normal: { cardmarket: { product: 200 } }, master: { cardmarket: { product: 201 } } },
      },
    },
  },
  'sets/korean/beta.json': set('korean/beta', '베타', 'ko', 'korean/original-era', [
    card('001', '페이검', 'Spinarak', 'ko'),
  ]),
});

/** The dataset as the release has it. */
export const sampleZip = (files: Record<string, Json> = sampleFiles(), compress = false): Buffer =>
  zipOf(
    Object.fromEntries(
      Object.entries(files).map(([name, content]) => [
        `cardcorpus-dataset-2026-12-29/v1/${name}`,
        JSON.stringify(content),
      ]),
    ),
    compress,
  );

/** What the two shops sell in the tests, as far as the import looks at it. */
export interface SampleShops {
  /** Cardmarket's number of a card and of its expansion. */
  singles: [product: number, expansion: number][];
  sealed: { id: number; name: string; category?: string; expansion: number }[];
  /** TCGplayer's groups. Only cards have a number. Everything has a picture unless it says so. */
  groups: {
    category: 3 | 85;
    id: number;
    name: string;
    released?: string;
    items: { id: number; name: string; number?: string; images?: number }[];
  }[];
}

/** Expansion 10 is the set Alpha in both languages, expansion 20 the Japanese Beta. */
export const sampleShops = (): SampleShops => ({
  singles: [
    [100, 10],
    [200, 20],
    [201, 20],
  ],
  sealed: [
    { id: 5001, name: 'Alpha Elite Trainer Box', category: 'Pokémon Elite Trainer Boxes', expansion: 10 },
    { id: 5002, name: 'Beta Booster Box', category: 'Pokémon Display', expansion: 20 },
  ],
  groups: [
    {
      category: 3,
      id: 9,
      name: 'ME01: Alpha',
      items: [
        { id: 900, name: 'Spinarak', number: '001/003' },
        { id: 655001, name: 'Alpha Elite Trainer Box' },
      ],
    },
  ],
});

const CARDMARKET = 'https://downloads.s3.cardmarket.com/productCatalog';
const TCGCSV = 'https://tcgcsv.com/tcgplayer';

/** The files of both shops by address. */
export const shopAnswers = ({ singles, sealed, groups }: SampleShops = sampleShops()): Record<string, unknown> => {
  const listed = (results: unknown[]) => ({ success: true, results });
  const groupsOf = (category: number) =>
    listed(
      groups
        .filter((group) => group.category === category)
        .map(({ id, name, released }) => ({ groupId: id, name, publishedOn: `${released ?? '2026-03-27'}T00:00:00` })),
    );
  return {
    [`${CARDMARKET}/productList/products_singles_6.json`]: {
      version: 1,
      products: singles.map(([idProduct, idExpansion]) => ({ idProduct, name: `Card ${idProduct}`, idExpansion })),
    },
    [`${CARDMARKET}/priceGuide/price_guide_6.json`]: {
      version: 1,
      priceGuides: singles.map(([idProduct]) => ({ idProduct, trend: 1 })),
    },
    [`${CARDMARKET}/productList/products_nonsingles_6.json`]: {
      version: 1,
      products: sealed.map(({ id, name, category = 'Pokémon Box Set', expansion }) => ({
        idProduct: id,
        name,
        categoryName: category,
        idExpansion: expansion,
      })),
    },
    [`${TCGCSV}/3/groups`]: groupsOf(3),
    [`${TCGCSV}/85/groups`]: groupsOf(85),
    ...Object.fromEntries(
      groups.map(({ category, id, items }) => [
        `${TCGCSV}/${category}/${id}/products`,
        listed(
          items.map(({ id: productId, name, number, images = 1 }) => ({
            productId,
            name,
            imageCount: images,
            extendedData: number ? [{ name: 'Number', value: number }] : [],
          })),
        ),
      ]),
    ),
  };
};

export const RELEASE = 'https://github.com/cardcorpus/pokemon-card-dataset/releases/latest/download';
export const SUM = 'ab'.repeat(32);

/** Everything an import asks for. The dataset goes into `dir`. */
export const sampleSource = (
  dir: string,
  {
    files = sampleFiles(),
    shops = shopAnswers(),
    previous,
    signal = new AbortController().signal,
  }: {
    files?: Record<string, Json>;
    shops?: Record<string, unknown>;
    previous?: Map<string, PriceRef>;
    signal?: AbortSignal;
  } = {},
): SourceIo & { notes: string[]; gaps: string[] } => {
  const file = path.join(dir, 'dataset.zip');
  writeFileSync(file, sampleZip(files));
  return Object.assign(
    fakeSource({ [`${RELEASE}/SHA256SUMS`]: `${SUM}  cardcorpus-dataset.zip\n`, ...shops }, previous),
    {
      signal,
      download: async (url: string, _name: string, check?: { sha256: string }) => {
        if (url !== `${RELEASE}/cardcorpus-dataset.zip` || check?.sha256 !== SUM)
          throw new Error('unexpected download');
        return file;
      },
    },
  );
};
