import { expect, test } from 'vitest';
import type { Filter } from './config.ts';
import { defaultConfig } from './defaults.ts';
import { kindOf, withKind } from './kind.ts';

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

test('changes only the kind and leaves every other filter where it is', () => {
  const products = withKind(config(LANG), 'product');
  expect(products).toEqual(config(LANG, { field: 'kind', op: 'in', values: ['product'] }));
  expect(withKind(products, 'card')).toEqual(config(LANG, { field: 'kind', op: 'in', values: ['card'] }));
  expect(withKind(products, null)).toEqual(config(LANG));
  const first = config({ field: 'kind', op: 'notIn', values: ['product'] }, LANG);
  expect(withKind(first, 'product')).toEqual(config({ field: 'kind', op: 'in', values: ['product'] }, LANG));
});
