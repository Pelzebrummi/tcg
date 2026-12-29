import { expect, test } from 'vitest';
import type { MarketplaceCard } from './dataset.ts';
import overrideFile from './overrides.json' with { type: 'json' };
import { corrected } from './overrides.ts';

const market = (...products: number[]): MarketplaceCard => ({
  cardmarket: products,
  variants: Object.fromEntries(products.map((product) => [`v${product}`, { cardmarket: { product } }])),
});

test('a wrong product is replaced for the card and its variants, and nothing else', () => {
  const card: MarketplaceCard = {
    cardmarket: [828209, 862172],
    variants: {
      holo: { cardmarket: { product: 828209 }, tcgplayer: { product: 9, subtype: 'holofoil' } },
      'reverse-holo': { cardmarket: { product: 828209, reverseHolo: true } },
      'cosmos-holo': { cardmarket: { product: 862172 } },
      stamp: { tcgplayer: { product: 8, subtype: 'normal' } },
    },
  };
  expect(corrected('english/destined-rivals/096', card)).toEqual({
    cardmarket: [825969, 862172],
    variants: {
      holo: { cardmarket: { product: 825969 }, tcgplayer: { product: 9, subtype: 'holofoil' } },
      'reverse-holo': { cardmarket: { product: 825969, reverseHolo: true } },
      'cosmos-holo': { cardmarket: { product: 862172 } },
      stamp: { tcgplayer: { product: 8, subtype: 'normal' } },
    },
  });
});

test('a card that the dataset has corrected stays, even if it still has the other product for a special version', () => {
  for (const card of [market(825969), market(825969, 828209), market(5)]) {
    expect(corrected('english/destined-rivals/096', card)).toEqual(card);
  }
});

test('of two exchanged cards each is corrected on its own', () => {
  const [normal, shiny] = ['english/call-of-legends/6', 'english/call-of-legends/sl4'];
  expect(corrected(normal, market(279643))?.cardmarket).toEqual([279649]);
  expect(corrected(shiny, market(279649))?.cardmarket).toEqual([279643]);
  expect(corrected(normal, market(279649))?.cardmarket).toEqual([279649]);
  expect(corrected(shiny, market(279643))?.cardmarket).toEqual([279643]);
});

test('a card without a product gets one, and keeps its own as soon as there is one', () => {
  const tcgplayer = { variants: { holo: { tcgplayer: { product: 9, subtype: 'holofoil' } } } };
  expect(corrected('english/ex-deoxys/107', tcgplayer)).toEqual({ ...tcgplayer, cardmarket: [276510] });
  expect(corrected('english/ex-deoxys/107', undefined)).toEqual({ cardmarket: [276510] });
  expect(corrected('english/ex-deoxys/107', market(5))).toEqual(market(5));
  expect(corrected('english/ex-deoxys/1', undefined)).toBeUndefined();
});

test('no product is given to two cards', () => {
  const given = [
    ...Object.values(overrideFile.wrong).map(({ to }) => to),
    ...Object.values(overrideFile.missing).map(({ product }) => product),
  ];
  expect(new Set(given).size).toBe(given.length);
});
