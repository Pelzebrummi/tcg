import { expect, test } from 'vitest';
import type { CmProduct } from './cardmarket.ts';
import { likelyExpansions } from './expansions.ts';
import type { TcgProduct } from './tcgcsv.ts';

const none = { trend: null, avg7: null, avg30: null, avg: null, low: null };
const products = (expansion: number, firstId: number, cards: [name: string, trend: number | null][]): CmProduct[] =>
  cards.map(([name, trend], i) => ({ id: firstId + i, name, expansion, plain: { ...none, trend }, alt: none }));
const card = (name: string, usd: number | null): TcgProduct => ({
  id: 1,
  name,
  hasImage: true,
  attributes: new Map(),
  finishes: [{ sub: 'Normal', usd }],
});

const cards = [
  card('Kestrel (001)', 100),
  card('Kestrel (001) (Parallel)', 9000),
  card('Ánima - Last Call (002)', 400),
  card('Moth (003)', null),
];
const names = ['Kestrel (XX01-001)', 'Kestrel (XX01-001)', 'Anima - Last Call (XX01-002)', 'Moth (XX01-003)'];
const edition = (expansion: number, firstId: number, trends: (number | null)[]) =>
  products(
    expansion,
    firstId,
    names.map((name, i) => [name, trends[i] ?? null]),
  );

test('finds the expansions whose card names fit best', () => {
  const other = products(8, 200, [
    ['Kestrel', 100],
    ['Heron', 100],
    ['Gull', 100],
  ]);
  const found = likelyExpansions(cards, [...other, ...edition(7, 100, []), ...products(9, 300, [['Heron', 5]])]);
  expect(found).toEqual([
    { expansion: 7, products: 4, share: 1, factor: null, example: 100 },
    { expansion: 8, products: 3, share: 1 / 5, factor: null, example: 200 },
  ]);
});

test('tells the prices of two languages with the same cards apart', () => {
  const japanese = edition(5, 100, [2000, 20, 100, 50]);
  const english = edition(6, 200, [9000, 100, 200, 50]);
  const found = likelyExpansions(cards, [...japanese, ...english]);
  expect(found.map(({ expansion, factor }) => [expansion, factor?.toFixed(1)])).toEqual([
    [6, '1.0'],
    [5, '4.5'],
  ]);
});

test('finds nothing when no name fits', () => {
  expect(likelyExpansions([card('Kestrel', 1)], products(9, 1, [['Heron', 1]]))).toEqual([]);
  expect(likelyExpansions([], products(9, 1, [['Heron', 1]]))).toEqual([]);
});
