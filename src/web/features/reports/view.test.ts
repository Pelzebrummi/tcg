import { describe, expect, test } from 'vitest';
import type { ReportConfig } from '#shared/report/config.ts';
import { defaultConfig } from '#shared/report/defaults.ts';
import type { ReportField } from '#shared/report/field.ts';
import { reportFields } from '#shared/report/fields.ts';
import { type Group, runReport } from '#shared/report/run.ts';
import { isSame } from '#shared/report/same.ts';
import { SAMPLE_GAMES, sampleRows } from '#shared/report/sample.ts';
import { closeParts, openCards, openGroup, openWithoutPrice, sortBy, type View, viewOf, withConfig } from './view.ts';

const fields = reportFields(SAMPLE_GAMES);
const rows = sampleRows(600);
const fieldOf = (id: string): ReportField => fields.find((field) => field.id === id)!;
const report = (changes: Partial<ReportConfig>): View => viewOf({ ...defaultConfig('desktop'), ...changes });
const run = ({ config }: View) => runReport(rows, config, fields);
const ids = (list: readonly { id: number }[]) => list.map(({ id }) => id).sort((a, b) => a - b);

describe('going into a group', () => {
  test.each([
    ['common fields', { groupBy: ['game', 'set', 'rarity'], search: 'flamm' }],
    ['fields with several values, bands and years', { groupBy: ['pokemon.types', 'price', 'paidYear'] }],
    ['a field that is filtered already', { groupBy: ['lang'], filters: [known('location'), langs('de', 'ja')] }],
    ['a field that no longer exists in between', { groupBy: ['game', 'pokemon.gone', 'lang'] }],
  ])('leads to exactly its cards on every level: %s', (_, changes) => {
    const follow = (view: View, groups: Group[]) => {
      expect(groups.length).toBeGreaterThan(0);
      for (const group of [groups[0]!, groups.at(-1)!]) {
        const inside = openGroup(view, group, 'Alles');
        const result = run(inside);
        expect(inside.config.filters).toEqual([...view.config.filters, group.filter]);
        expect(result.totals).toEqual(group.totals);
        expect(ids(result.rows)).toEqual(ids(group.rows));
        expect(result.groups.map(({ key }) => key)).toEqual(group.children.map(({ key }) => key));
        if (result.groups.length > 0) follow(inside, result.groups);
        else expect(inside.config.groupBy).toEqual([]);
      }
    };
    const start = report(changes);
    follow(start, run(start).groups);
  });

  test('and out again restores every level', () => {
    const start = report({ groupBy: ['game', 'set', 'rarity'], filters: [langs('de', 'en')] });
    const first = openGroup(start, run(start).groups[0]!, 'Alles');
    const second = openGroup(first, run(first).groups[0]!, 'Pokémon');
    expect(second.opened).toHaveLength(2);
    expect(closeParts(second, 1)).toEqual(first);
    expect(closeParts(second, 0)).toEqual(start);
  });

  test('remembers what the report was called when one went in', () => {
    const start = report({ groupBy: ['game', 'set'] });
    const first = openGroup(start, run(start).groups[0]!, 'Meine Karten');
    const second = openGroup(first, run(first).groups[0]!, 'Pokémon');
    expect([start, first, second].map(({ name }) => name)).toEqual([null, 'Meine Karten', 'Meine Karten']);
    expect(closeParts(second, 1).name).toBe('Meine Karten');
    expect(withConfig(first, start.config).name).toBe(null);
  });

  test('cards without a price are a part of the report as well, but no level', () => {
    const start = report({ groupBy: ['game', 'set'] });
    const inside = openWithoutPrice(start, 'Alles');
    const { totals, groups } = run(inside);
    expect(totals.pieces).toBe(run(start).totals.withoutPrice);
    expect(totals.pieces).toBeGreaterThan(0);
    expect(groups[0]!.field.id).toBe('game');
    expect(closeParts(inside, 0)).toEqual(start);
    expect(closeParts(openGroup(inside, groups[0]!, 'Ohne Preis'), 0)).toEqual(start);
  });

  test('all cards of the groups can be seen at once, until one groups them again', () => {
    const start = report({ groupBy: ['game', 'set'] });
    const game = openGroup(start, run(start).groups[0]!, 'Alles');
    const cards = openCards(game, 'Pokémon');
    expect(run(cards).groups).toEqual([]);
    expect(run(cards).totals).toEqual(run(game).totals);
    expect(closeParts(cards, 1)).toEqual(game);
    expect(closeParts(cards, 0)).toEqual(start);
    expect(withConfig(cards, { ...cards.config, sort: [] }).opened).toHaveLength(2);
    expect(withConfig(cards, { ...cards.config, groupBy: ['lang'] }).opened).toEqual(game.opened);
  });

  test('keeps what was changed inside when one goes out', () => {
    const start = report({ groupBy: ['game', 'set', 'rarity', 'condition'] });
    const inside = openGroup(start, run(start).groups[0]!, 'Alles');
    const changed = withConfig(inside, {
      ...inside.config,
      groupBy: ['lang', 'set', 'rarity', 'condition'],
      filters: [...inside.config.filters, known('price')],
    });
    expect(changed.opened).toHaveLength(1);
    const outside = closeParts(changed, 0);
    expect(outside.config.filters).toEqual([known('price')]);
    // The engine and the server know four levels at most.
    expect(outside.config.groupBy).toEqual(['game', 'lang', 'set', 'rarity']);
  });

  test('forgets the group when its filter is taken away or changed', () => {
    const start = report({ groupBy: ['game', 'lang', 'set'] });
    const first = openGroup(start, run(start).groups[0]!, 'Alles');
    const second = openGroup(first, run(first).groups[0]!, 'Pokémon');
    const [game, lang] = second.config.filters;
    const without = withConfig(second, { ...second.config, filters: [lang!] });
    expect(without.opened.map(({ levels }) => levels)).toEqual([['lang']]);
    const other = withConfig(second, { ...second.config, filters: [game!, langs('de', 'ja')] });
    expect(other.opened.map(({ levels }) => levels)).toEqual([['game']]);
    expect(closeParts(other, 0).config.filters).toEqual([langs('de', 'ja')]);
  });
});

describe('sorting by the head of a column', () => {
  const sorted = (sort: ReportConfig['sort'], id: string, add = false) =>
    sortBy({ ...defaultConfig('desktop'), sort }, fieldOf(id), add).sort;

  test('starts in the direction one expects and turns round with the second click', () => {
    expect(sorted([{ field: 'value', dir: 'desc' }], 'name')).toEqual([{ field: 'name', dir: 'asc' }]);
    expect(sorted([{ field: 'name', dir: 'asc' }], 'name')).toEqual([{ field: 'name', dir: 'desc' }]);
    expect(sorted([], 'price')).toEqual([{ field: 'price', dir: 'desc' }]);
    expect(sorted([], 'paidOn')).toEqual([{ field: 'paidOn', dir: 'desc' }]);
  });

  test('adds a second criterion and turns it round without touching the first', () => {
    const both = sorted([{ field: 'set', dir: 'asc' }], 'price', true);
    expect(both).toEqual([
      { field: 'set', dir: 'asc' },
      { field: 'price', dir: 'desc' },
    ]);
    expect(sorted(both, 'price', true)).toEqual([
      { field: 'set', dir: 'asc' },
      { field: 'price', dir: 'asc' },
    ]);
    expect(sorted(both, 'price')).toEqual([{ field: 'price', dir: 'desc' }]);
  });
});

test('two settings are the same whatever the order of their properties', () => {
  const config = report({ filters: [langs('de')] }).config;
  const { columns, sort, ...rest } = config;
  expect(isSame(config, { sort, columns, ...rest, filters: [{ values: ['de'], op: 'in', field: 'lang' }] })).toBe(true);
  expect(isSame(config, { ...config, columns: [...columns].reverse() })).toBe(false);
});

function known(field: string) {
  return { field, op: 'known' as const, known: true };
}
function langs(...values: string[]) {
  return { field: 'lang', op: 'in' as const, values };
}
