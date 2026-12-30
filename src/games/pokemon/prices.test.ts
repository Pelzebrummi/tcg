import { expect, test } from 'vitest';
import { fakeSource } from '../lib/testing.ts';
import { card, type MarketplaceCard, type RawCard } from './dataset.ts';
import {
  type ColumnChoice,
  columnChoice,
  estimateFromJapanese,
  fillFromEnglish,
  lenderOf,
  ownPrices,
} from './prices.ts';

const usual: ColumnChoice = (_, around) => around;
const cardWith = (variants: Record<string, object>, more: object = {}): RawCard =>
  card.parse({
    id: '1',
    name: 'Webarak',
    language: 'en',
    rarity: 'Common',
    variants: Object.entries(variants).map(([id, v]) => ({ id, name: id, ...v })),
    defaultVariant: Object.keys(variants)[0],
    ...more,
  });
const market = (cardmarket: number[], variants: MarketplaceCard['variants'] = {}): MarketplaceCard => ({
  cardmarket,
  variants,
});
const tierOf = (rarity: string) =>
  ({ Common: 'common', 'Common (C)': 'common', Uncommon: 'uncommon', 'Rare (R)': 'holo', 'Art Rare (AR)': 'chase' })[
    rarity
  ];

test('normal and reverse holo share a product and differ in the column', () => {
  const two = cardWith({ n: { finish: 'non_holo' }, r: { finish: 'reverse_holo' } });
  const offers = market([7], {
    n: { cardmarket: { product: 7 }, tcgplayer: { product: 9, subtype: 'normal' } },
    r: { cardmarket: { product: 7, reverseHolo: true }, tcgplayer: { product: 9, subtype: 'reverse-holofoil' } },
  });
  expect(ownPrices(two, offers, usual)).toEqual([
    { cardmarket: { product: 7, alt: false }, tcgplayer: { product: 9, sub: 'Normal' } },
    { cardmarket: { product: 7, alt: true }, tcgplayer: { product: 9, sub: 'Reverse Holofoil' } },
  ]);
});

test('ball patterns are products of their own with figures in the reverse holo columns', () => {
  const pattern = cardWith({ n: { finish: 'non_holo' }, m: { finish: 'master_ball' } });
  const offers = market([7, 8], { n: { cardmarket: { product: 7 } }, m: { cardmarket: { product: 8 } } });
  expect(ownPrices(pattern, offers, usual)[1]).toEqual({ cardmarket: { product: 8, alt: true } });
});

test('a product with sales in one column only is read from that column', () => {
  const holo = cardWith({ h: { finish: 'holo' } });
  const offers = market([7], { h: { cardmarket: { product: 7 } } });
  expect(ownPrices(holo, offers, () => true)).toEqual([{ cardmarket: { product: 7, alt: true } }]);
});

test('the only product of a card goes to its standard variant and the reverse holo', () => {
  const three = cardWith({
    n: { finish: 'non_holo' },
    r: { finish: 'reverse_holo' },
    s: { finish: 'non_holo', stamp: 'gym_stamp' },
  });
  expect(ownPrices(three, market([7]), usual)).toEqual([
    { cardmarket: { product: 7, alt: false } },
    { cardmarket: { product: 7, alt: true } },
    null,
  ]);
  expect(ownPrices(three, market([7, 8]), usual)).toEqual([null, null, null]);
  expect(ownPrices(three, undefined, usual)).toEqual([null, null, null]);
});

test('where only the reverse holo has a product, its first column belongs to the usual version', () => {
  const rare = cardWith({ t: { finish: 'tinsel_holo' }, m: { finish: 'master_ball' }, r: { finish: 'reverse_holo' } });
  const offers = market([7, 8], {
    m: { cardmarket: { product: 8 } },
    r: { cardmarket: { product: 7, reverseHolo: true } },
    t: { tcgplayer: { product: 9, subtype: 'holofoil' } },
  });
  expect(ownPrices(rare, offers, () => true)).toEqual([
    { cardmarket: { product: 7, alt: false }, tcgplayer: { product: 9, sub: 'Holofoil' } },
    { cardmarket: { product: 8, alt: true } },
    { cardmarket: { product: 7, alt: true } },
  ]);
  const stamped = cardWith({ h: { finish: 'holo' }, r: { finish: 'reverse_holo', stamp: 'gym_stamp' } });
  const extra = market([7, 8], { r: { cardmarket: { product: 7, reverseHolo: true } } });
  expect(ownPrices(stamped, extra, usual)[0]).toBeNull();
});

test('a ball pattern without a product does not get the price of the normal card', () => {
  const pattern = cardWith({ n: { finish: 'non_holo' }, m: { finish: 'master_ball' } });
  expect(ownPrices(pattern, market([7], { n: { cardmarket: { product: 7 } } }), usual)[1]).toBeNull();
});

test('the same card with another printed code is the same product', () => {
  const codes = cardWith({ a: { finish: 'holo', serialCode: 'A' }, b: { finish: 'holo', serialCode: 'B' } });
  const [a, b] = ownPrices(codes, market([7], { a: { cardmarket: { product: 7 } } }), usual);
  expect(b).toEqual(a);
});

test('the column follows the sales, and the finish when there are none', async () => {
  const host = 'https://downloads.s3.cardmarket.com/productCatalog';
  const products = [1, 2, 3, 4].map((idProduct) => ({ idProduct, name: 'x', idExpansion: 1 }));
  const row = (idProduct: number, plain: number | null, holo: number | null) => ({
    idProduct,
    trend: plain,
    avg7: plain,
    avg30: plain,
    'trend-holo': holo,
    'avg7-holo': holo,
    'avg30-holo': holo,
  });
  const source = fakeSource({
    [`${host}/productList/products_singles_6.json`]: { version: 1, products },
    [`${host}/priceGuide/price_guide_6.json`]: {
      version: 1,
      priceGuides: [row(1, 2, null), row(2, null, 2), row(3, 2, 3)],
    },
  });
  const column = await columnChoice(source);
  expect([column(1, true), column(2, false)]).toEqual([false, true]);
  expect([column(3, true), column(3, false), column(4, true), column(99, false)]).toEqual([true, false, true, false]);
  expect(source.notes).toEqual([]);
});

test('without the price file the finish decides and the owner learns about it', async () => {
  const source = fakeSource({});
  const column = await columnChoice(source);
  expect([column(1, true), column(1, false)]).toEqual([true, false]);
  expect(source.notes).toHaveLength(1);
});

const english = cardWith({
  n: { finish: 'non_holo', edition: 'unlimited' },
  f: { finish: 'non_holo', edition: 'first_edition' },
  h: { finish: 'holo' },
});
const lender = lenderOf(english, [
  { cardmarket: { product: 1, alt: false }, tcgplayer: { product: 11, sub: 'Unlimited' } },
  { tcgplayer: { product: 11, sub: '1st Edition' } },
  { cardmarket: { product: 3, alt: false } },
]);

test('western languages take the product of the same variant of the English card', () => {
  const german = cardWith(
    {
      u: { finish: 'non_holo', edition: 'unlimited' },
      f: { finish: 'non_holo', edition: 'first_edition' },
      h: { finish: 'holo', stamp: 'gym_stamp' },
      r: { finish: 'reverse_holo' },
    },
    { language: 'de' },
  );
  expect(fillFromEnglish(german, [null, null, null, null], lender)).toEqual([
    { cardmarket: { product: 1, alt: false }, tcgplayer: { product: 11, sub: 'Unlimited' } },
    // The English first edition is another print, sold in America for many times as much.
    { cardmarket: { product: 1, alt: false } },
    null,
    null,
  ]);
});

test('without a product on Cardmarket the American price is an estimate for other languages', () => {
  const german = cardWith({ u: { finish: 'non_holo', edition: 'unlimited' } }, { language: 'de' });
  const american = lenderOf(english, [{ tcgplayer: { product: 11, sub: 'Unlimited' } }, null, null]);
  expect(fillFromEnglish(german, [null], american)).toEqual([
    { tcgplayer: { product: 11, sub: 'Unlimited' }, estimate: true },
  ]);
});

test('own products of a language stay', () => {
  const german = cardWith({ h: { finish: 'holo' } }, { language: 'de' });
  const own = { cardmarket: { product: 5, alt: false } };
  expect(fillFromEnglish(german, [own], lender)).toEqual([own]);
  expect(fillFromEnglish(german, [own], undefined)).toEqual([own]);
});

const japanese = lenderOf(
  cardWith(
    { n: { finish: 'non_holo' }, m: { finish: 'master_ball' }, s: { finish: 'holo', stamp: '30th_anniversary_stamp' } },
    { language: 'ja', rarity: 'Common (C)' },
  ),
  [
    { cardmarket: { product: 1, alt: false } },
    { cardmarket: { product: 2, alt: true } },
    { cardmarket: { product: 3, alt: false } },
  ],
);
const estimate = (variant: object, rarity: string | null, sameSet = false) =>
  estimateFromJapanese(cardWith({ x: variant }, { language: 'ko', rarity }), [null], japanese, sameSet, tierOf)[0];

test('Asian languages get the Japanese price of the matching finish as an estimate', () => {
  expect(estimate({ finish: 'master_ball' }, 'Common')).toEqual({
    cardmarket: { product: 2, alt: true },
    estimate: true,
  });
  expect(estimate({ finish: 'reverse_holo' }, 'Common')).toBeNull();
});

test('a card of unknown finish is taken for the standard one', () => {
  expect(estimate({}, 'Common')?.cardmarket?.product).toBe(1);
});

test('the same picture in another rarity is another card', () => {
  expect(estimate({ finish: 'non_holo' }, 'Art Rare (AR)')).toBeNull();
  expect(estimate({ finish: 'non_holo' }, 'Rare (R)')).toBeNull();
  expect(estimate({ finish: 'non_holo' }, null)?.cardmarket?.product).toBe(1);
});

test('a logo on all Japanese cards does not matter within the same set only', () => {
  expect(estimate({ finish: 'holo' }, 'Common')).toBeNull();
  expect(estimate({ finish: 'holo' }, 'Common', true)?.cardmarket?.product).toBe(3);
});
