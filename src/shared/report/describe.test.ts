import { describe, expect, test } from 'vitest';
import type { Filter, ReportConfig } from './config.ts';
import { describeReport } from './describe.ts';
import { reportFields } from './fields.ts';
import { SAMPLE_GAMES, sampleProduct, sampleRow } from './sample.ts';

const fields = reportFields(SAMPLE_GAMES);
const base: ReportConfig = { search: '', filters: [], groupBy: [], sort: [], columns: [] };
const rows = [
  sampleRow({ lang: 'de', location: 'Vitrine' }),
  sampleRow({ lang: 'en', set: { ...sampleRow().set, key: 'en/test' } }),
];
const phrases = (config: Partial<ReportConfig>) =>
  describeReport({ ...base, ...config }, fields, rows).map((p) => p.text.replaceAll('\u00a0', ' '));

describe('describeReport', () => {
  const cases: [string, Filter][] = [
    ['Sprache: Deutsch, Japanisch', { field: 'lang', op: 'in', values: ['de', 'ja'] }],
    ['Sprache nicht: Deutsch', { field: 'lang', op: 'notIn', values: ['de'] }],
    ['Set: Testset (Englisch)', { field: 'set', op: 'in', values: ['en/test'] }],
    ['Lagerort: Vitrine, ohne Angabe', { field: 'location', op: 'in', values: ['Vitrine', ''] }],
    ['Ohne Lagerort', { field: 'location', op: 'in', values: [''] }],
    ['Mit Lagerort', { field: 'location', op: 'notIn', values: [''] }],
    ['Typ: Feuer', { field: 'pokemon.types', op: 'in', values: ['Fire'] }],
    ['Verkaufbar (€$): ja', { field: 'cyberpunk.sell', op: 'in', values: ['true'] }],
    ['Wert ab 5,00 €', { field: 'value', op: 'range', min: 500, max: null }],
    ['Wert bis 5,00 €', { field: 'value', op: 'range', min: null, max: 500 }],
    ['Wert 5,00 € bis 20,00 €', { field: 'value', op: 'range', min: 500, max: 2000 }],
    ['KP: 70', { field: 'pokemon.hp', op: 'range', min: 70, max: 70 }],
    ['Änderung in 30 Tagen über 0 €', { field: 'change30', op: 'range', min: 1, max: null }],
    ['Änderung in 30 Tagen unter 0 €', { field: 'change30', op: 'range', min: null, max: -1 }],
    ['Hinzugefügt seit 01.12.2026', { field: 'addedAt', op: 'days', from: '2026-12-01', to: null }],
    ['Hinzugefügt in den letzten 30 Tagen', { field: 'addedAt', op: 'last', days: 30 }],
    ['Kaufdatum bis 01.12.2026', { field: 'paidOn', op: 'days', from: null, to: '2026-12-01' }],
    ['Kaufdatum 01.12.2026 bis 31.12.2026', { field: 'paidOn', op: 'days', from: '2026-12-01', to: '2026-12-31' }],
    ['Kaufdatum: 01.12.2026', { field: 'paidOn', op: 'days', from: '2026-12-01', to: '2026-12-01' }],
    ['Ohne Preis', { field: 'price', op: 'known', known: false }],
    ['Gegradet', { field: 'grading', op: 'known', known: true }],
  ];
  test.each(cases)('%s', (text, filter) => expect(phrases({ filters: [filter] })).toEqual([text]));

  test('says nothing about filters that do nothing', () => {
    const filters: Filter[] = [
      { field: 'gone', op: 'in', values: ['x'] },
      { field: 'lang', op: 'in', values: [] },
      { field: 'price', op: 'range', min: null, max: null },
    ];
    expect(phrases({ filters, groupBy: ['gone'], sort: [{ field: 'gone', dir: 'asc' }], search: '  ' })).toEqual([]);
  });
  describe('with products', () => {
    const mixed = (filter: Filter, all = [...rows, sampleProduct()]) =>
      describeReport({ ...base, filters: [filter] }, fields, all).map(({ text }) => text);
    test.each<[string, Filter]>([
      ['Nur Karten', { field: 'kind', op: 'in', values: ['card'] }],
      ['Nur Produkte', { field: 'kind', op: 'in', values: ['product'] }],
      ['Ohne Produkte', { field: 'kind', op: 'notIn', values: ['product'] }],
      ['Produktart: Top-Trainer-Box, Tin', { field: 'product', op: 'in', values: ['etb', 'tin'] }],
      ['Zustand: Versiegelt', { field: 'condition', op: 'in', values: ['SEALED'] }],
    ])('%s', (text, filter) => expect(mixed(filter)).toEqual([text]));
    test('who has no product never reads that only cards are meant', () => {
      for (const filter of [
        { field: 'kind', op: 'in', values: ['card'] },
        { field: 'kind', op: 'notIn', values: ['product'] },
      ] satisfies Filter[])
        expect(mixed(filter, rows)).toEqual([]);
      expect(mixed({ field: 'kind', op: 'in', values: ['product'] }, rows)).toEqual(['Nur Produkte']);
    });
  });
  test('a set without any card left has no name, and its key would say nothing', () => {
    const filters: Filter[] = [{ field: 'set', op: 'in', values: ['cyberpunk/group-24845'] }];
    expect(phrases({ filters })).toEqual(['Set: nicht mehr vorhanden']);
  });
  test('covers search, grouping and order, and points back to the filter', () => {
    const config: ReportConfig = {
      ...base,
      search: ' glut ',
      filters: [
        { field: 'gone', op: 'in', values: ['x'] },
        { field: 'game', op: 'in', values: ['pokemon'] },
      ],
      groupBy: ['lang', 'set'],
      sort: [
        { field: 'value', dir: 'desc' },
        { field: 'name', dir: 'asc' },
      ],
    };
    expect(describeReport(config, fields, rows)).toEqual([
      { part: 'search', index: 0, text: 'Suche: „glut“' },
      { part: 'filter', index: 1, text: 'Spiel: Pokémon' },
      { part: 'group', index: 0, text: 'Gruppiert nach Sprache, Set' },
      { part: 'sort', index: 0, text: 'Sortiert nach Wert (absteigend), Name' },
    ]);
  });
});
