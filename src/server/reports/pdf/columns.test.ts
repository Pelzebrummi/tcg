import PDFDocument from 'pdfkit';
import { describe, expect, test } from 'vitest';
import { DEFAULT_COLUMNS } from '#shared/report/defaults.ts';
import { reportFields } from '#shared/report/fields.ts';
import { SAMPLE_GAMES, sampleRow, sampleRows } from '#shared/report/sample.ts';
import { type Need, planColumns, shareOut } from './columns.ts';
import { printWidth, STYLES } from './paper.ts';
import { createTypesetter } from './typesetter.ts';

const sum = (numbers: readonly number[]) => numbers.reduce((a, b) => a + b, 0);

describe('sharing out the width', () => {
  const short: Need = { least: 20, cells: Array(100).fill(30), isText: false };
  const wraps = (needs: Need[], widths: number[]) =>
    needs.map(({ cells }, i) => cells.filter((cell) => cell > widths[i]! + 0.001).length);

  test('with room for everything only texts get wider', () => {
    const name: Need = { least: 30, cells: [40, 80, 120], isText: true };
    const widths = shareOut([name, short], 400);
    expect(widths[1]).toBeCloseTo(30);
    expect(sum(widths)).toBeCloseTo(400);
    expect(sum(shareOut([short, short], 400))).toBeCloseTo(400);
  });

  test('without it a few long cells wrap instead of many ordinary ones', () => {
    const oneLong: Need = { least: 30, cells: [...Array(99).fill(60), 500], isText: true };
    const allLong: Need = { least: 30, cells: Array(100).fill(150), isText: true };
    const needs = [oneLong, allLong, short];
    const widths = shareOut(needs, 260);
    expect(sum(widths)).toBeCloseTo(260);
    expect(wraps(needs, widths)).toEqual([1, 0, 0]);
  });

  test('no word is broken as long as all of them fit, otherwise every column lacks the same part', () => {
    const wide: Need = { least: 90, cells: Array(50).fill(400), isText: true };
    for (const [i, width] of shareOut([wide, wide, short], 210).entries())
      expect(width).toBeGreaterThanOrEqual([90, 90, 20][i]!);
    expect(shareOut([wide, wide, short], 100)).toEqual([45, 45, 10]);
  });
});

describe('the plan of a table', () => {
  const type = createTypesetter(new PDFDocument({ size: 'A4', margin: 0 }));
  const fields = reportFields(SAMPLE_GAMES).filter(({ can }) => can.column);
  const pick = (ids: readonly string[]) => fields.filter(({ id }) => ids.includes(id));
  const rows = sampleRows(120);

  test('is as wide as the page', () => {
    for (const chosen of [pick(['name', 'value']), pick(DEFAULT_COLUMNS.pdf), fields]) {
      const { columns, landscape } = planColumns(chosen, rows, type);
      const last = columns.at(-1)!;
      expect(last.x + last.width).toBeCloseTo(printWidth(landscape), 1);
      for (const [i, { x }] of columns.slice(1).entries()) expect(x).toBeGreaterThan(columns[i]!.x + columns[i]!.width);
    }
  });

  test('keeps the usual columns in the table when there are too many, and leaves none out', () => {
    const { columns, below, landscape, cell } = planColumns(fields, rows, type);
    const inTable = columns.map(({ field }) => field);
    expect(landscape).toBe(true);
    expect(cell.size).toBeGreaterThanOrEqual(STYLES.cell.size * 0.8 - 0.001);
    expect(inTable.map(({ id }) => id)).toEqual(expect.arrayContaining([...DEFAULT_COLUMNS.pdf]));
    expect(below.length).toBeGreaterThan(5);
    expect(fields.filter((field) => inTable.includes(field) || below.includes(field))).toEqual(fields);
    expect(inTable.filter((field) => below.includes(field))).toEqual([]);
  });

  test('has room for signs behind the price, or behind the value without a price', () => {
    const row = sampleRow();
    const own = sampleRow({ price: { ...row.price, origin: 'own' } });
    const signed = (ids: string[], price = own) =>
      planColumns(pick(ids), [row, price], type)
        .columns.filter(({ signs }) => signs > 0)
        .map(({ field }) => field.id);
    expect(signed(['name', 'price', 'value'])).toEqual(['price']);
    expect(signed(['name', 'value'])).toEqual(['value']);
    expect(signed(['name', 'price', 'value'], row)).toEqual([]);
  });

  test('exists for a report whose cards have nothing in a column', () => {
    const { columns } = planColumns(pick(['name', 'note', 'artist']), [sampleRow({ artist: null })], type);
    expect(columns).toHaveLength(3);
    for (const { width } of columns) expect(width).toBeGreaterThan(20);
  });
});
