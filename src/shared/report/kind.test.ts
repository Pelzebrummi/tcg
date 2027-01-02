import { expect, test } from 'vitest';
import type { Filter } from './config.ts';
import { defaultConfig } from './defaults.ts';
import { columnsFor, isOnlyProducts, kindOf, withKind } from './kind.ts';

const config = (...filters: Filter[]) => ({ ...defaultConfig('pdf'), filters });
const LANG: Filter = { field: 'lang', op: 'in', values: ['de'] };

test.each<[string, Filter[], 'card' | 'product' | null]>([
  ['nothing', [], null],
  ['another filter', [LANG], null],
  ['products', [LANG, { field: 'kind', op: 'in', values: ['product'] }], 'product'],
  ['everything but products', [{ field: 'kind', op: 'notIn', values: ['product'] }], 'card'],
  ['both', [{ field: 'kind', op: 'in', values: ['card', 'product'] }], null],
  ['an unfinished filter', [{ field: 'kind', op: 'in', values: [] }], null],
  ['an unknown value', [{ field: 'kind', op: 'in', values: ['coin'] }], null],
  ['types of products', [{ field: 'product', op: 'known', known: true }], null],
])('reads what a report is limited to: %s', (_, filters, kind) => expect(kindOf(config(...filters))).toBe(kind));

test.each<[string, Filter[], boolean]>([
  ['nothing', [], false],
  ['products', [LANG, { field: 'kind', op: 'in', values: ['product'] }], true],
  ['cards', [{ field: 'kind', op: 'in', values: ['card'] }], false],
  ['some types', [{ field: 'product', op: 'in', values: ['etb', 'display'] }], true],
  ['a type or cards', [{ field: 'product', op: 'in', values: ['etb', ''] }], false],
  ['any type', [{ field: 'product', op: 'known', known: true }], true],
  ['no type', [{ field: 'product', op: 'known', known: false }], false],
  ['all but one type', [{ field: 'product', op: 'notIn', values: ['etb'] }], false],
  ['an unfinished type', [{ field: 'product', op: 'in', values: [] }], false],
])('knows when only products can be left: %s', (_, filters, is) => {
  expect(isOnlyProducts(config(...filters))).toBe(is);
});

test('leaves out what no product has, and calls their variant what it is', () => {
  const products = config({ field: 'kind', op: 'in', values: ['product'] });
  const columns = ['name', 'set', 'number', 'rarity', 'variant', 'grading', 'condition', 'value'];
  expect(columnsFor(products, columns)).toEqual(['name', 'set', 'product', 'condition', 'value']);
  expect(columnsFor(products, ['product', 'name', 'variant'])).toEqual(['product', 'name']);
  // A table needs a column.
  expect(columnsFor(products, ['number'])).toEqual(['number']);
  // The same list, so that nothing is drawn again.
  expect(columnsFor(config(LANG), columns)).toBe(columns);
});

test('changes only the kind and leaves every other filter where it is', () => {
  const products = withKind(config(LANG), 'product');
  expect(products).toEqual(config(LANG, { field: 'kind', op: 'in', values: ['product'] }));
  expect(withKind(products, 'card')).toEqual(config(LANG, { field: 'kind', op: 'in', values: ['card'] }));
  expect(withKind(products, null)).toEqual(config(LANG));
  const first = config({ field: 'kind', op: 'notIn', values: ['product'] }, LANG);
  expect(withKind(first, 'product')).toEqual(config({ field: 'kind', op: 'in', values: ['product'] }, LANG));
});
