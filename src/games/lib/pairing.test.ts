import { describe, expect, test } from 'vitest';
import type { CmProduct } from './cardmarket.ts';
import { pairByRank, type RankedPrint } from './pairing.ts';

const none = { trend: null, avg7: null, avg30: null, avg: null, low: null };
const print = (id: string, name: string | null, rarityRank = 1, usd: number | null = null): RankedPrint => ({
  id,
  number: id,
  name,
  rarityRank,
  usd,
});
const product = (id: number, name: string, trend: number | null = null): CmProduct => ({
  id,
  name,
  expansion: 1,
  plain: none,
  alt: { ...none, trend },
});
const pairs = (result: { pairs: ReadonlyMap<string, number> }) => Object.fromEntries(result.pairs);

// Kestrel exists as a cheap regular card and as an expensive alternate art.
const prints = [
  print('001', 'Kestrel', 1, 50),
  print('002', 'Ánima - Last Call', 2),
  print('168', 'Kestrel', 6, 90000),
];
const products = [product(12, 'Kestrel', 80000), product(11, 'Anima - Last call', 200), product(10, 'Kestrel', 40)];

describe('a new expansion', () => {
  test('is paired in the order of the product numbers', () => {
    expect(pairByRank(prints, products)).toEqual({
      pairs: new Map([
        ['001', 10],
        ['002', 11],
        ['168', 12],
      ]),
      problem: null,
    });
  });

  test('is refused as a whole when a product is missing or too many', () => {
    const short = pairByRank(prints, products.slice(1));
    expect(short.pairs.size).toBe(0);
    expect(short.problem).toBe('Anzahl der Karten bei Cardmarket: 2, erwartet: 3.');
    expect(pairByRank(prints, [...products, product(13, 'Kestrel')]).pairs.size).toBe(0);
  });

  test('is refused as a whole when a name does not agree', () => {
    const shifted = pairByRank(prints, [
      product(9, 'Kestrel'),
      product(10, 'Kestrel'),
      product(11, 'Anima - Last Call'),
    ]);
    expect(shifted.pairs.size).toBe(0);
    expect(shifted.problem).toBe('Bei Nummer 002 steht dort „Kestrel“ statt „Ánima - Last Call“.');
  });

  test('is refused as a whole when two cards of the same name are swapped', () => {
    const swapped = [product(10, 'Kestrel', 80000), product(11, 'Anima - Last Call', 200), product(12, 'Kestrel', 40)];
    const result = pairByRank(prints, swapped);
    expect(result.pairs.size).toBe(0);
    expect(result.problem).toBe('Die Preise von „Kestrel“ (001 und 168) wirken vertauscht.');
  });

  test('is accepted when the rarer card is cheaper at TCGplayer too', () => {
    const odd = [print('001', 'Kestrel', 1, 900), print('168', 'Kestrel', 6, 500)];
    expect(pairByRank(odd, [product(1, 'Kestrel', 700), product(2, 'Kestrel', 600)]).pairs.size).toBe(2);
  });

  test('of equal rarity is refused only when TCGplayer clearly shows the opposite', () => {
    const promos = [print('019', 'Kestrel', 5, 300), print('037', 'Kestrel', 5, 6000)];
    expect(pairByRank(promos, [product(1, 'Kestrel', 4000), product(2, 'Kestrel', 200)]).problem).toContain(
      'vertauscht',
    );
    expect(pairByRank(promos, [product(1, 'Kestrel', 1100), product(2, 'Kestrel', 1000)]).problem).toBeNull();
    expect(pairByRank(promos, [product(1, 'Kestrel'), product(2, 'Kestrel', 200)]).problem).toBeNull();
  });

  test('of an unknown rarity is judged by the prices at TCGplayer alone', () => {
    const market = [product(1, 'Kestrel', 40), product(2, 'Kestrel', 80000)];
    const chase = (usd: number | null) => [print('001', 'Kestrel', 1, 50), print('172', 'Kestrel', 0, usd)];
    expect(pairByRank(chase(90000), market)).toEqual({
      pairs: new Map([
        ['001', 1],
        ['172', 2],
      ]),
      problem: null,
    });
    expect(pairByRank(chase(10), market).problem).toContain('vertauscht');
    const unsure = pairByRank(chase(null), market);
    expect(unsure.pairs.size).toBe(0);
    expect(unsure.problem).toContain('warten noch auf Preise');
  });

  test('leaves cards of the same name open until prices can confirm them', () => {
    const early = pairByRank(prints, [
      product(10, 'Kestrel'),
      product(11, 'Anima - Last Call'),
      product(12, 'Kestrel', 80000),
    ]);
    expect(pairs(early)).toEqual({ '002': 11 });
    expect(early.problem).toBe(
      'Karten mit gleichem Namen warten noch auf Preise, die ihre Zuordnung bestätigen (Anzahl: 2).',
    );
  });

  test('may contain cards nobody has described yet', () => {
    const gap = [print('001', 'Kestrel', 1, 50), print('002', null), print('168', 'Kestrel', 6, 90000)];
    expect(pairByRank(gap, products).pairs.get('168')).toBe(12);
  });

  test('that Cardmarket does not sell yet is no problem', () => {
    expect(pairByRank(prints, [])).toEqual({ pairs: new Map(), problem: null });
  });
});

describe('pairs of the current catalogue', () => {
  const known = new Map([
    ['001', 10],
    ['002', 11],
    ['168', 12],
  ]);

  test('stay when a later file breaks count, order and prices', () => {
    const later = [
      product(10, 'Kestrel', 90000),
      product(11, 'Anima - Last Call', 1),
      product(12, 'Kestrel', 30),
      product(9, 'Something New'),
    ];
    const result = pairByRank(prints, later, known);
    expect(pairs(result)).toEqual({ '001': 10, '002': 11, '168': 12 });
    expect(result.problem).toBe('Anzahl der Karten bei Cardmarket: 4, erwartet: 3.');
  });

  test('end when the product disappears or gets another name', () => {
    const gone = pairByRank(prints, [product(10, 'Kestrel', 40), product(11, 'Anima - Other', 200)], known);
    expect(pairs(gone)).toEqual({ '001': 10 });
    expect(gone.problem).toBe('Anzahl der Karten bei Cardmarket: 2, erwartet: 3.');
    expect(pairByRank(prints, [], known).problem).toBe('Anzahl der Karten bei Cardmarket: 0, erwartet: 3.');
  });

  test('do not hinder new cards from being paired among themselves', () => {
    const more = [...prints, print('169', 'Moth', 1)];
    const result = pairByRank(more, [...products, product(5, 'Moth')], known);
    expect(pairs(result)).toEqual({ '001': 10, '002': 11, '168': 12, '169': 5 });
  });

  test('are compared with new cards of the same name', () => {
    const result = pairByRank(prints, products, new Map([['001', 12]]));
    expect(pairs(result)).toEqual({ '001': 12 });
    expect(result.problem).toContain('Bei Nummer 002');
    const lone = pairByRank([prints[0]!, prints[2]!], [products[0]!, products[2]!], new Map([['001', 12]]));
    expect(pairs(lone)).toEqual({ '001': 12 });
    expect(lone.problem).toContain('vertauscht');
  });

  test('never use a product twice', () => {
    const twice = pairByRank(
      prints,
      products,
      new Map([
        ['001', 10],
        ['168', 10],
      ]),
    );
    expect(pairs(twice)).toEqual({ '001': 10, '002': 11, '168': 12 });
  });
});
