import { describe, expect, test } from 'vitest';
import type { CollectionRow } from '../card.ts';
import type { Filter, ReportConfig } from './config.ts';
import { facetCounts } from './facets.ts';
import { reportFields } from './fields.ts';
import { SAMPLE_GAMES, sampleRow, sampleRows } from './sample.ts';

const fields = reportFields(SAMPLE_GAMES);
const none: CollectionRow['price'] = { value: null, origin: null, day: null, flags: [] };
const rows = [
  sampleRow({ lang: 'de', quantity: 2, attrs: { types: ['Fire', 'Water'] } }),
  sampleRow({ lang: 'ja', location: 'Vitrine', price: none, paidOn: '2026-05-01', attrs: { types: ['Water'] } }),
  sampleRow({ lang: 'en', location: 'Vitrine', price: { ...none, value: 1200 }, paidOn: '2025-05-01' }),
];
const config = (...filters: Filter[]): ReportConfig => ({ search: '', filters, groupBy: [], sort: [], columns: [] });
const values = (field: string, c: ReportConfig, list = rows) => {
  const facet = facetCounts(list, c, fields, field);
  if (facet?.kind !== 'values') throw new Error('expected values');
  return facet.values.map((v) => [v.key, v.label, v.pieces, v.value]);
};

describe('facetCounts', () => {
  test('counts pieces and value per option, without a value last', () => {
    expect(values('location', config())).toEqual([
      ['Vitrine', 'Vitrine', 2, 1200],
      ['', 'Ohne Lagerort', 2, 1000],
    ]);
  });
  test('ignores the filter of its own field but obeys all others', () => {
    const c = config({ field: 'lang', op: 'in', values: ['ja'] }, { field: 'location', op: 'in', values: ['Vitrine'] });
    expect(values('lang', c)).toEqual([
      ['en', 'Englisch', 1, 1200],
      ['ja', 'Japanisch', 1, null],
    ]);
    expect(values('location', c)).toEqual([['Vitrine', 'Vitrine', 1, null]]);
    expect(values('lang', { ...config(), search: 'vitrine' })).toHaveLength(2);
  });
  test('counts a card with two types in both', () => {
    expect(values('pokemon.types', config({ field: 'lang', op: 'notIn', values: ['en'] }))).toEqual([
      ['Fire', 'Feuer', 2, 1000],
      ['Water', 'Wasser', 3, 1000],
    ]);
  });
  test('keeps ticked values visible when nothing matches them, so they can be unticked', () => {
    const c = config(
      { field: 'lang', op: 'in', values: ['de', 'fr'] },
      { field: 'location', op: 'in', values: ['Vitrine'] },
    );
    expect(values('lang', c)).toEqual([
      ['de', 'Deutsch', 0, 0],
      ['en', 'Englisch', 1, 1200],
      ['ja', 'Japanisch', 1, null],
      ['fr', 'Französisch', 0, 0],
    ]);
  });
  test('gives the limits for amounts and days', () => {
    expect(facetCounts(rows, config({ field: 'price', op: 'range', min: 9999, max: null }), fields, 'price')).toEqual({
      kind: 'range',
      min: 500,
      max: 1200,
      missing: 1,
    });
    expect(facetCounts(rows, config(), fields, 'paidOn')).toEqual({
      kind: 'days',
      from: '2025-05-01',
      to: '2026-05-01',
      missing: 2,
    });
    expect(facetCounts([], config(), fields, 'price')).toEqual({ kind: 'range', min: null, max: null, missing: 0 });
  });
  test('knows nothing about unknown fields', () => {
    expect(facetCounts(rows, config(), fields, 'gone.color')).toBe(null);
  });
  // Usually 5 to 10 ms. The limit is far above, because other tests run at the same time.
  test('10,000 rows are counted while the finger is still on the screen', () => {
    const many = sampleRows(10_000);
    const c = config(
      { field: 'lang', op: 'in', values: ['de', 'ja'] },
      { field: 'price', op: 'range', min: 5, max: null },
    );
    for (const field of ['name', 'set', 'pokemon.types', 'value', 'addedAt']) {
      const times = Array.from({ length: 5 }, () => {
        const start = performance.now();
        facetCounts(many, c, fields, field);
        return performance.now() - start;
      });
      expect(Math.min(...times)).toBeLessThan(150);
    }
  });
});
