import { describe, expect, test } from 'vitest';
import type { ReportConfig } from '#shared/report/config.ts';
import { defaultConfig } from '#shared/report/defaults.ts';
import { reportFields } from '#shared/report/fields.ts';
import { runReport } from '#shared/report/run.ts';
import { SAMPLE_GAMES, sampleRow, sampleRows } from '#shared/report/sample.ts';
import { cardFrom, cardInstead, cardsBetween, groupsOf, type Line, linesOf, steadyCard } from './lines.ts';

const fields = reportFields(SAMPLE_GAMES);
const report = (rows = sampleRows(300), changes: Partial<ReportConfig> = {}) =>
  runReport(rows, { ...defaultConfig('phone'), groupBy: ['set'], ...changes }, fields);
const idsOf = (lines: readonly Line[]) =>
  lines.flatMap((line) => (line.kind === 'cards' ? line.rows.map(({ id }) => id) : []));
const OPEN: ReadonlySet<string> = new Set();

describe('lines on screen', () => {
  test('hold every card of the report once and in its order, one or several to a line', () => {
    const { groups } = report();
    const expected = groups.flatMap(({ rows }) => rows.map(({ id }) => id));
    const single = linesOf(groupsOf(report()), OPEN, 1);
    expect(idsOf(single)).toEqual(expected);
    expect(single.filter(({ kind }) => kind === 'divider').map(({ group }) => group.label)).toEqual(
      groups.map(({ label }) => label),
    );
    const triple = linesOf(groupsOf(report()), OPEN, 3);
    expect(idsOf(triple)).toEqual(expected);
    // A new group starts a new line, so no line mixes cards of two groups.
    expect(triple).toHaveLength(groups.reduce((sum, { rows }) => sum + 1 + Math.ceil(rows.length / 3), 0));
    expect(new Set(triple.map(({ key }) => key)).size).toBe(triple.length);
  });

  test('of a folded group are only its divider, with the figures of all its cards', () => {
    const groups = groupsOf(report());
    const folded = groups[1]!;
    const lines = linesOf(groups, new Set([folded.id]), 1);
    const own = lines.filter(({ group }) => group === folded);
    expect(own).toHaveLength(1);
    expect(own[0]!.group.totals).toEqual(report().groups[1]!.totals);
    expect(idsOf(lines)).toHaveLength(300 - folded.rows.length);
  });

  test('stay folded under the same name when a filter changes the group', () => {
    const everything = groupsOf(report());
    const german = groupsOf(report(undefined, { filters: [{ field: 'rarity', op: 'in', values: ['Selten'] }] }));
    const known = new Set(everything.map(({ id }) => id));
    expect(german.length).toBeGreaterThan(0);
    expect(german.every(({ id }) => known.has(id))).toBe(true);
  });

  test('have no divider without grouping, and there are none without cards', () => {
    const lines = linesOf(groupsOf(report(undefined, { groupBy: [] })), OPEN, 1);
    expect(lines).toHaveLength(300);
    expect(lines.every(({ kind }) => kind === 'cards')).toBe(true);
    expect(groupsOf(report([]))).toEqual([]);
    expect(groupsOf(report([], { groupBy: [] }))).toEqual([]);
  });
});

describe('when only the data changes', () => {
  const row = (id: number) => ({ ...sampleRow(), id });
  /** Cards below each other, each 40 px high, as they are drawn. */
  const drawn = (ids: readonly number[]) => ({
    lines: linesOf(groupsOf(report(ids.map(row), { groupBy: [], sort: [] })), OPEN, 1),
    measures: ids.map((_, index) => ({ start: 200 + index * 40, end: 240 + index * 40 })),
  });
  const ids = Array.from({ length: 50 }, (_, index) => index + 1);
  const others = (gone: number) => ids.filter((id) => id !== gone);
  /** With the cards 21 to 35 in sight. */
  const steady = (after: readonly number[], top = 1000, bottom = 1600) =>
    steadyCard(drawn(ids), drawn(after), top, bottom);

  test('the first card in sight stays where it is when others come or go above it', () => {
    expect(steady([101, 102, 103, ...ids])).toEqual({ id: 21, below: 0 });
    expect(steady(ids.slice(2))).toEqual({ id: 21, below: 0 });
    expect(steady([45, ...others(45)])).toEqual({ id: 21, below: 0 });
  });

  test('a card in sight that goes away or gets another place is not followed', () => {
    expect(steady(others(21))).toEqual({ id: 22, below: 40 });
    expect(steady([21, ...others(21)])).toEqual({ id: 22, below: 40 });
    expect(steady([...others(25), 25])).toEqual({ id: 21, below: 0 });
  });

  test('at the start of the list one sees what has come', () => {
    expect(steady([101, 102, ...ids], 200, 800)).toBeNull();
    expect(steady([101, 102, ...ids], 0, 600)).toBeNull();
  });

  test('without any of the cards in sight there is nothing to hold', () => {
    expect(steady(ids.slice(0, 5))).toBeNull();
  });
});

describe('moving with the arrow keys', () => {
  // Two groups with five and two cards, three to a line: 1 2 3 / 4 5 / 6 7
  const rows = [1, 2, 3, 4, 5].map((id) => sampleRow({ id, lang: 'de' }));
  rows.push(...[6, 7].map((id) => sampleRow({ id, lang: 'en', price: { ...sampleRow().price, value: 1 } })));
  const groups = groupsOf(report(rows, { groupBy: ['lang'] }));
  const lines = linesOf(groups, OPEN, 3);

  test('keeps the column and skips dividers', () => {
    expect(cardFrom(lines, 2, { down: 1 })).toBe(5);
    expect(cardFrom(lines, 5, { down: 1 })).toBe(7);
    expect(cardFrom(lines, 3, { down: 1 })).toBe(5);
    expect(cardFrom(lines, 6, { down: -1 })).toBe(4);
    expect(cardFrom(lines, 5, { right: 1 })).toBe(6);
    expect(cardFrom(lines, 6, { right: -1 })).toBe(5);
  });

  test('stops at both ends and starts with the first card', () => {
    expect(cardFrom(lines, 2, { down: -1 })).toBe(2);
    expect(cardFrom(lines, 7, { right: 1 })).toBe(7);
    expect(cardFrom(lines, 1, { down: Number.POSITIVE_INFINITY })).toBe(6);
    expect(cardFrom(lines, null, { down: 1 })).toBe(1);
    // The card may just have been deleted or filtered away.
    expect(cardFrom(lines, 99, { down: 1 })).toBe(1);
    expect(cardFrom([], null, { down: 1 })).toBe(null);
  });

  test('a range takes what is visible between two cards, in either direction', () => {
    expect(cardsBetween(lines, 2, 5)).toEqual([2, 3, 4, 5]);
    expect(cardsBetween(lines, 7, 4)).toEqual([4, 5, 6, 7]);
    const folded = linesOf(groups, new Set([groups[0]!.id]), 3);
    expect(cardsBetween(folded, 6, 7)).toEqual([6, 7]);
    // The start of the range has been folded away since.
    expect(cardsBetween(folded, 2, 7)).toEqual([7]);
  });

  test('goes on with the next card that stays when the active one is deleted, at the end with the one before', () => {
    expect(cardInstead(lines, 3, new Set([3, 4]))).toBe(5);
    expect(cardInstead(lines, 7, new Set([6, 7]))).toBe(5);
    expect(cardInstead(lines, 2, new Set([1, 2, 3, 4, 5, 6, 7]))).toBe(null);
  });
});
