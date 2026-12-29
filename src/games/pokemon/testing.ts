import { crc32, deflateRawSync } from 'node:zlib';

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
  printedTotal: 3,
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
  'sets/german/alpha.json': set('german/alpha', 'Erste Ordnung', 'de', 'german/mega-evolution', [
    card('001', 'Webarak', 'Spinarak', 'de', {
      variants: [variant('normal', 'non_holo'), variant('reverse', 'reverse_holo')],
    }),
  ]),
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
