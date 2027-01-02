import { describe, expect, test } from 'vitest';
import type { ReportConfig } from './config.ts';
import { DEFAULT_COLUMNS, defaultConfig, READY_REPORTS } from './defaults.ts';
import { describeReport } from './describe.ts';
import { reportFields } from './fields.ts';
import { runReport } from './run.ts';
import { SAMPLE_GAMES, sampleProduct, sampleRows } from './sample.ts';
import { reportConfigSchema } from './schema.ts';

const fields = reportFields(SAMPLE_GAMES);
const rows = sampleRows(800);
const known = (config: ReportConfig) =>
  [
    ...config.columns,
    ...config.groupBy,
    ...config.filters.map((f) => f.field),
    ...config.sort.map((s) => s.field),
  ].every((id) => fields.some((f) => f.id === id));
const ready = (id: string) => runReport(rows, READY_REPORTS.find((r) => r.id === id)!.config, fields);

describe('defaults', () => {
  test('show the most valuable entries first on every device', () => {
    for (const device of ['phone', 'desktop', 'pdf'] as const) {
      const config = defaultConfig(device);
      expect(known(config)).toBe(true);
      expect(config.columns).toEqual(DEFAULT_COLUMNS[device]);
      const report = runReport(rows, config, fields);
      expect(report.rows).toHaveLength(800);
      expect(report.rows[0]!.price.value! * report.rows[0]!.quantity).toBe(
        Math.max(...rows.map((r) => (r.price.value ?? 0) * r.quantity)),
      );
    }
  });
  test('cannot be changed by accident', () => {
    defaultConfig('phone').columns.push('note');
    expect(defaultConfig('phone').columns).not.toContain('note');
  });
});

describe('ready-made reports', () => {
  test('have unique names and give a result', () => {
    expect(new Set(READY_REPORTS.map((r) => r.id)).size).toBe(READY_REPORTS.length);
    expect(READY_REPORTS.length).toBeGreaterThanOrEqual(6);
    expect(READY_REPORTS.length).toBeLessThanOrEqual(8);
    for (const { id, name, config } of READY_REPORTS) {
      expect(known(config), name).toBe(true);
      expect(reportConfigSchema.parse(config)).toEqual(config);
      expect(ready(id).rows.length, name).toBeGreaterThan(0);
      expect(describeReport(config, fields, rows).length, name).toBeGreaterThan(0);
    }
  });
  test('answer their question', () => {
    expect(ready('ohne-preis').rows.every((r) => r.price.value === null)).toBe(true);
    expect(ready('ab-50').rows.every((r) => r.price.value! >= 5000)).toBe(true);
    const winners = ready('gewinner').rows.map((r) => r.change30! * r.quantity);
    expect(winners).toEqual(winners.toSorted((a, b) => b - a));
    expect(winners.at(-1)).toBeGreaterThan(0);
    const losers = ready('verlierer').rows.map((r) => r.change30! * r.quantity);
    expect(losers).toEqual(losers.toSorted((a, b) => a - b));
    expect(losers.at(-1)).toBeLessThan(0);
    expect(ready('kaeufe').groups[0]!.label).toBe('Dezember 2026');
  });
  test('the most valuable cards are cards, everything else speaks of the whole collection', () => {
    const box = sampleProduct({ id: 9001, price: { ...sampleProduct().price, value: 900_000 } });
    const opened = sampleProduct({ id: 9002, price: { value: null, origin: null, day: null, flags: [] } });
    const has = READY_REPORTS.filter(({ config }) =>
      runReport([...rows, box, opened], config, fields).rows.some(({ product }) => product),
    );
    expect(has.map(({ name }) => name)).toEqual(['Wert nach Set', 'Wert nach Sprache', 'Ohne Preis', 'Ab 50 €']);
    expect(ready('wertvollste').rows.length).toBe(rows.filter(({ price }) => price.value !== null).length);
  });
});

describe('reportConfigSchema', () => {
  const config = defaultConfig('pdf');
  test('accepts unknown fields, because a game may come back', () => {
    const saved = { ...config, groupBy: ['magic.color'] };
    expect(reportConfigSchema.parse(saved)).toEqual(saved);
  });
  test.each([
    ['five levels', { ...config, groupBy: ['a', 'b', 'c', 'd', 'e'] }],
    ['an invalid day', { ...config, filters: [{ field: 'paidOn', op: 'days', from: '2026-02-30', to: null }] }],
    ['an unknown operation', { ...config, filters: [{ field: 'paidOn', op: 'like', values: [] }] }],
    ['a text as amount', { ...config, filters: [{ field: 'price', op: 'range', min: '5', max: null }] }],
    ['an unknown direction', { ...config, sort: [{ field: 'price', dir: 'up' }] }],
    ['a missing part', { search: '' }],
  ])('refuses %s', (_, input) => expect(reportConfigSchema.safeParse(input).success).toBe(false));
});
