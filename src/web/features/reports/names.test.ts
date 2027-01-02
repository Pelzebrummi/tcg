import { describe, expect, test } from 'vitest';
import type { ReportConfig } from '#shared/report/config.ts';
import { defaultConfig, READY_REPORTS } from '#shared/report/defaults.ts';
import { reportFields } from '#shared/report/fields.ts';
import { SAMPLE_GAMES, sampleProduct, sampleRows } from '#shared/report/sample.ts';
import { contentsOf, describedName, screenTitle } from './names.ts';

const fields = reportFields(SAMPLE_GAMES);
const rows = sampleRows(200);
const config = (changes: Partial<ReportConfig>): ReportConfig => ({ ...defaultConfig('phone'), ...changes });
const nameOf = (changes: Partial<ReportConfig>) => describedName(config(changes), fields, rows);

const japanese = { field: 'lang', op: 'in' as const, values: ['ja'] };
const from5 = { field: 'price', op: 'range' as const, min: 500, max: null };

describe('a report without a name', () => {
  test('is recognised as a ready-made one, however it is sorted and whatever it shows about the cards', () => {
    for (const { name, config: ready } of READY_REPORTS) {
      expect(nameOf({ ...ready, columns: ['name'], sort: [] })).toBe(name);
    }
  });

  test('is otherwise called after what it shows', () => {
    expect(nameOf({})).toBe('Alle Karten');
    expect(nameOf({ groupBy: ['lang', 'pokemon.gone', 'set'] })).toBe('Wert nach Sprache, Set');
    expect(nameOf({ filters: [japanese], groupBy: ['set'] })).toBe('Sprache: Japanisch');
    expect(nameOf({ search: 'zahn' })).toBe('Suche: „zahn“');
    expect(nameOf({ filters: [japanese, from5] })).toBe('Auswertung');
  });

  test('keeps its title while somebody types into the search', () => {
    const titleOf = (changes: Partial<ReportConfig>) => screenTitle(config(changes), fields, rows);
    expect(titleOf({ search: 'zahn', groupBy: ['set'] })).toBe('Wert nach Set');
    expect(titleOf({ search: 'zahn', filters: [japanese] })).toBe('Sprache: Japanisch');
    expect(titleOf({ search: 'zahn' })).toBe('Auswertung');
    expect(titleOf({})).toBe('Alle Karten');
  });

  test('never gets a name that fills the screen', () => {
    const names = ['Flammpfote', 'Ätherschwinge', 'Blitzzahn', 'Moosgeist', 'Nebelpanzer', 'Ölauge', 'Steinkralle'];
    const name = nameOf({ filters: [{ field: 'name', op: 'in', values: names }] });
    expect(name.length).toBeLessThanOrEqual(60);
    expect(name).toMatch(/^Name: Flammpfote, .* …$/);
  });
});

test('a report of everything names the kinds there are', () => {
  const box = sampleProduct({ id: 9001 });
  const grouped = config({ groupBy: ['set'] });
  expect(describedName(config({}), fields, [...rows, box])).toBe('Alle Karten und Produkte');
  expect(describedName(config({}), fields, [box])).toBe('Alle Produkte');
  expect(contentsOf(grouped, fields, [...rows, box])).toBe('Alle Karten und Produkte; gruppiert nach Set');
  expect(screenTitle(config({ search: 'x' }), fields, [...rows, box])).toBe('Auswertung');
});

test('a saved report says what it contains', () => {
  const contents = (changes: Partial<ReportConfig>) => contentsOf(config(changes), fields, rows);
  expect(contents({})).toBe('Alle Karten');
  expect(contents({ groupBy: ['set'] })).toBe('Alle Karten; gruppiert nach Set');
  expect(contents({ filters: [japanese, from5], search: 'zahn', groupBy: ['set', 'rarity'] })).toBe(
    'Suche: „zahn“; Sprache: Japanisch; Preis ab 5,00\u00a0€; gruppiert nach Set, Seltenheit',
  );
});
