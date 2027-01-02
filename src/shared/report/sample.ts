import type { CollectionRow } from '../card.ts';
import { CONDITIONS } from '../conditions.ts';
import { addDays } from '../days.ts';
import type { GameMeta } from '../game.ts';
import { PRODUCT_NAMES, type ProductType, productSort } from '../products.ts';
import { numberSort } from '../text.ts';

/** Made-up cards for tests and demos. Nothing here is real data. */

export const SAMPLE_DAY = '2026-12-29';

const game = (id: string, name: string): Omit<GameMeta, 'languages' | 'facets' | 'categories'> => ({
  id,
  name,
  attribution: [],
  requests: [],
  notice: '',
});

export const SAMPLE_GAMES: GameMeta[] = [
  {
    ...game('pokemon', 'Pokémon'),
    languages: [
      { code: 'de', name: 'Deutsch', short: 'DE' },
      { code: 'en', name: 'Englisch', short: 'EN' },
      { code: 'ja', name: 'Japanisch', short: 'JP' },
    ],
    facets: [
      {
        id: 'types',
        label: 'Typ',
        kind: 'options',
        values: { Grass: 'Pflanze', Fire: 'Feuer', Water: 'Wasser', Psychic: 'Psycho' },
      },
      { id: 'stage', label: 'Stufe oder Art', kind: 'option' },
      { id: 'hp', label: 'KP', kind: 'number' },
    ],
    categories: { pokemon: 'Pokémon', trainer: 'Trainer', energy: 'Energie' },
  },
  {
    ...game('cyberpunk', 'Cyberpunk'),
    languages: [
      { code: 'en', name: 'Englisch', short: 'EN' },
      { code: 'fr', name: 'Französisch', short: 'FR' },
    ],
    facets: [
      { id: 'color', label: 'Farbe', kind: 'option', values: { Red: 'Rot', Blue: 'Blau' } },
      { id: 'cost', label: 'Kosten', kind: 'number' },
      { id: 'sell', label: 'Verkaufbar (€$)', kind: 'flag' },
    ],
    categories: { legend: 'Legende', unit: 'Einheit', gear: 'Ausrüstung', program: 'Programm' },
  },
];

/** One German card worth 5 €, without any of the voluntary details. */
export const sampleRow = (changes: Partial<CollectionRow> = {}): CollectionRow => ({
  id: 1,
  printKey: 'pokemon/german/testset/001',
  game: 'pokemon',
  lang: 'de',
  product: null,
  name: 'Flammpfote',
  nameAlt: null,
  number: '001/100',
  numberSort: numberSort(changes.number === undefined ? '001/100' : changes.number),
  set: {
    key: 'pokemon/german/testset',
    name: 'Testset',
    nameAlt: null,
    code: 'TST',
    series: 'Testserie',
    released: '2026-03-27',
  },
  rarity: 'Selten',
  rarityRank: 3,
  category: 'pokemon',
  artist: 'Mika Muster',
  image: null,
  attrs: { types: ['Fire'], stage: 'Basis', hp: 70 },
  variantKey: 'normal',
  variant: 'Normal',
  finish: null,
  edition: null,
  condition: 'NM',
  grader: null,
  grade: null,
  quantity: 1,
  location: null,
  note: null,
  paid: null,
  paidOn: null,
  ownPrice: null,
  price: { value: 500, origin: 'cardmarket', day: SAMPLE_DAY, flags: [] },
  change7: null,
  change30: null,
  photo: null,
  addedAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-01T12:00:00.000Z',
  ...changes,
});

/** One sealed German trainer box of the same set worth 60 €. */
export const sampleProduct = (changes: Partial<CollectionRow> & { product?: ProductType } = {}): CollectionRow => {
  const { product = 'etb' } = changes;
  return sampleRow({
    printKey: `pokemon/products/${product}/de`,
    product,
    name: `Testset ${PRODUCT_NAMES[product]}`,
    number: null,
    numberSort: productSort(product),
    rarity: null,
    rarityRank: 0,
    category: null,
    artist: null,
    attrs: {},
    variantKey: 'product',
    variant: PRODUCT_NAMES[product],
    condition: 'SEALED',
    price: { value: 6000, origin: 'cardmarket', day: SAMPLE_DAY, flags: [] },
    ...changes,
  });
};

/** Small generator with a seed, so every run sees the same collection. */
export const sampleRandom = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const FIRST = [
  'Flamm',
  'Äther',
  'Blitz',
  'Moos',
  'Nebel',
  'Öl',
  'Stein',
  'Wellen',
  'Zwirn',
  'Übel',
  'Birken',
  'Donner',
];
const LAST = ['pfote', 'schwinge', 'zahn', 'geist', 'panzer', 'auge', 'kralle', 'maul', 'horn', 'flosse'];
const JAPANESE = ['ほのおネコ', 'かぜトリ', 'いわガメ', 'みずウオ', 'もりクマ', 'かげオニ'];
const SETS = ['Anfang', 'Nebelmeer', 'Sturmpfad', 'Glutherz', 'Set 2', 'Set 10', 'Mondlicht', 'Ödland'];
const RARITIES = ['Häufig', 'Ungewöhnlich', 'Selten', 'Doppelselten', 'Geheim Selten'];
const TYPES = ['Grass', 'Fire', 'Water', 'Psychic'];
const PLACES = ['Ordner 1', 'Ordner 2', 'Ordner 10', 'Vitrine'];

/** Picks from one stream of random numbers. */
const chooser = (seed: number) => {
  const random = sampleRandom(seed);
  const below = (n: number) => Math.floor(random() * n);
  return {
    random,
    below,
    pick: <T>(list: readonly T[]): T => list[below(list.length)]!,
    maybe: <T>(chance: number, make: () => T): T | null => (random() < chance ? make() : null),
  };
};

/** Facts of a made-up print. The same card always gets the same facts, in every row that owns it. */
const samplePrint = (cyber: boolean, lang: string, setIndex: number, card: number) => {
  const { random, below, pick, maybe } = chooser(setIndex * 1000 + card + (cyber ? 1e6 : 0));
  // Every language of a Pokémon set is a set of its own, a Cyberpunk set holds all languages.
  const setKey = cyber ? `cyberpunk/set-${setIndex}` : `pokemon/${lang}/set-${setIndex}`;
  const german = `${pick(FIRST)}${pick(LAST)}`;
  const japanese = pick(JAPANESE);
  const rank = below(RARITIES.length);
  const sell = maybe(0.8, () => random() < 0.5);
  const value = maybe(0.92, () => Math.max(2, Math.round(20 * 10 ** (random() * 3.6))));
  const attrs: CollectionRow['attrs'] = cyber
    ? { color: pick(['Red', 'Blue', 'Purple']), cost: below(9), ...(sell === null ? {} : { sell }) }
    : {
        types: TYPES.filter(() => random() < 0.35),
        stage: pick(['Basis', 'Phase 1', 'Phase 2']),
        hp: 30 + 10 * below(30),
      };
  return {
    value,
    facts: {
      printKey: `${setKey}/${String(card).padStart(3, '0')}`,
      number: `${String(card).padStart(3, '0')}/150`,
      game: cyber ? 'cyberpunk' : 'pokemon',
      lang,
      name: lang === 'ja' ? japanese : german,
      nameAlt: lang === 'ja' ? german : null,
      set: {
        key: setKey,
        name: SETS[setIndex]!,
        nameAlt: null,
        code: `S${setIndex}`,
        series: setIndex < 4 ? 'Erste Serie' : 'Zweite Serie',
        released: addDays('2023-02-01', setIndex * 170),
      },
      rarity: RARITIES[rank]!,
      rarityRank: rank + 1,
      category: pick(cyber ? ['legend', 'unit', 'gear', 'program'] : ['pokemon', 'pokemon', 'trainer', 'energy']),
      artist: maybe(0.9, () => `Künstler ${1 + below(60)}`),
      attrs,
    },
  };
};

const FINISHES = [
  { variantKey: 'normal', variant: 'Normal', finish: null },
  { variantKey: 'reverse-holo', variant: 'Reverse Holo', finish: 'Reverse Holo' },
  { variantKey: 'holo', variant: 'Holo', finish: 'Holo' },
];

/** A mixed collection: several languages and games, missing prices, purchase prices, places and grades. */
export const sampleRows = (count: number, seed = 1): CollectionRow[] => {
  const { random, below, pick, maybe } = chooser(seed);

  const priceOf = (value: number | null, own: number | null, lang: string): CollectionRow['price'] => {
    if (own !== null) return { value: own, origin: 'own', day: SAMPLE_DAY, flags: [] };
    if (value === null) return { value, origin: null, day: null, flags: random() < 0.3 ? ['offer'] : [] };
    const origin = random() < 0.9 ? 'cardmarket' : 'tcgplayer';
    if (lang === 'ja' && random() < 0.3) return { value, origin, day: SAMPLE_DAY, flags: ['estimate'] };
    if (random() < 0.05) return { value, origin, day: addDays(SAMPLE_DAY, -10), flags: ['old', 'thin'] };
    return { value, origin, day: SAMPLE_DAY, flags: [] };
  };

  return Array.from({ length: count }, (_, index): CollectionRow => {
    const cyber = random() < 0.2;
    const lang = pick(cyber ? ['en', 'en', 'fr'] : ['de', 'de', 'ja', 'en']);
    const { facts, value } = samplePrint(cyber, lang, below(SETS.length), 1 + below(150));
    const own = maybe(0.03, () => 100 * (1 + below(400)));
    const graded = random() < 0.04;
    const day = addDays(SAMPLE_DAY, -below(900));
    const addedAt = `${day}T${String(below(24)).padStart(2, '0')}:30:00.000Z`;
    const change = (chance: number, size: number) =>
      value === null || own !== null ? null : maybe(chance, () => Math.round(value * (random() - 0.5) * size));
    return sampleRow({
      ...facts,
      ...pick(FINISHES),
      id: index + 1,
      edition: maybe(0.05, () => '1. Edition'),
      condition: random() < 0.7 ? 'NM' : pick(CONDITIONS),
      grader: graded ? pick(['PSA', 'CGC']) : null,
      grade: graded ? String(6 + below(5)) : null,
      quantity: random() < 0.75 ? 1 : 1 + below(6),
      location: maybe(0.7, () => pick(PLACES)),
      note: maybe(0.05, () => 'Geschenk'),
      paid: maybe(0.6, () => below(5000)),
      paidOn: maybe(0.5, () => day),
      ownPrice: own,
      price: priceOf(value, own, lang),
      change7: change(0.9, 0.2),
      change30: change(0.8, 0.6),
      photo: maybe(0.1, () => `foto-${index}`),
      addedAt,
      updatedAt: addedAt,
    });
  });
};
