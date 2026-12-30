import { expect, test } from 'vitest';
import type { FieldId } from '#shared/report/config.ts';
import { reportFields } from '#shared/report/fields.ts';
import { SAMPLE_GAMES, sampleRow } from '#shared/report/sample.ts';
import { totalsOf } from '#shared/report/totals.ts';
import { columnOf, hiddenFigure } from './columns.ts';

const fields = reportFields(SAMPLE_GAMES);
const field = (id: FieldId) => fields.find((candidate) => candidate.id === id)!;
/** Twenty cards, the last of which has a note and a number much longer than those of the others. */
const rows = Array.from({ length: 20 }, (_, id) => {
  const isLong = id === 19;
  return sampleRow({ id, note: isLong ? 'Vom Flohmarkt in Leipzig' : 'Tausch', number: isLong ? '1204/1207' : '7' });
});
const idsOf = (id: FieldId, cards = rows) => columnOf(field(id), cards).widest.map((row) => row.id);

test('a few very long texts do not make a column wide, but every number fits into its own', () => {
  expect(idsOf('note')).not.toContain(19);
  expect(idsOf('number')).toContain(19);
  // With so few cards none of them is an exception.
  expect(idsOf('note', rows.slice(15))).toContain(19);
});

test('a figure with a decimal place is wider than a round one that is higher', () => {
  const worth = [2000, 1244, 400, 875].map((value, id) => {
    const card = sampleRow({ id, paid: 1000 });
    return { ...card, price: { ...card.price, value } };
  });
  expect(worth.map((card) => field('gainPercent').raw(card))).toEqual(['100', '24,4', '-60', '-12,5']);
  expect(idsOf('gainPercent', worth)).toEqual([1, 3]);
});

test('cards without a text say nothing about the width of a column', () => {
  const [first, ...others] = rows;
  expect(idsOf('note', [first!, ...others.map((row) => ({ ...row, note: null }))])).toEqual([first!.id]);
  expect(idsOf('note', [{ ...first!, note: null }])).toEqual([]);
});

test('a column has room for the total of every group, also when gains and losses cancel each other out', () => {
  const cards = [4000, 9000, -13000].map((change30, id) => sampleRow({ id, quantity: 2, change30 }));
  const change = field('change30');
  const { sum } = columnOf(change, cards);
  expect(totalsOf(cards).change30).toBe(0);
  expect(sum).toBeGreaterThanOrEqual(totalsOf(cards.slice(0, 2)).change30!);
  expect(columnOf(field('price'), cards).sum).toBeNull();
});

test('only what rows do not show anyway is worth a line of its own', () => {
  expect(hiddenFigure(field('change30'))?.id).toBe('change30');
  expect(hiddenFigure(field('addedAt'))?.id).toBe('addedAt');
  for (const id of ['value', 'price', 'name', 'number'] as const) expect(hiddenFigure(field(id))).toBeNull();
});
