import { describe, expect, test } from 'vitest';
import type { CollectionRow } from '../card.ts';
import { PRODUCTS } from '../products.ts';
import type { Filter, ReportConfig } from './config.ts';
import { reportFields } from './fields.ts';
import { type Group, runReport } from './run.ts';
import { SAMPLE_GAMES, sampleProduct, sampleRandom, sampleRow, sampleRows } from './sample.ts';

const fields = reportFields(SAMPLE_GAMES);
const config = (changes: Partial<ReportConfig> = {}): ReportConfig => ({
  search: '',
  filters: [],
  groupBy: [],
  sort: [],
  columns: [],
  ...changes,
});
const run = (rows: CollectionRow[], changes: Partial<ReportConfig> = {}) => runReport(rows, config(changes), fields);
const price = (value: number | null, flags: CollectionRow['price']['flags'] = []): CollectionRow['price'] =>
  value === null
    ? { value, origin: null, day: null, flags }
    : { value, origin: 'cardmarket', day: '2026-12-29', flags };
/** Rows with ids 1, 2, 3 ... */
const rowsOf = (...list: Partial<CollectionRow>[]) => list.map((changes, i) => sampleRow({ id: i + 1, ...changes }));
const ids = (rows: readonly CollectionRow[]) => rows.map((row) => row.id);
const outline = (groups: readonly Group[]) => groups.map((g) => [g.label, g.totals.pieces]);
const leaves = (groups: readonly Group[]): Group[] =>
  groups.flatMap((g) => (g.children.length > 0 ? leaves(g.children) : [g]));

describe('filters', () => {
  const rows = rowsOf(
    {
      name: 'Äther',
      lang: 'de',
      location: 'Ordner 1',
      paid: 100,
      paidOn: '2026-01-31',
      photo: 'a',
      attrs: { types: ['Fire', 'Water'], hp: 60 },
      price: price(499),
    },
    {
      name: 'リザ',
      nameAlt: 'Glutdrache',
      lang: 'ja',
      location: '  ',
      attrs: { types: [] },
      price: price(500),
      quantity: 3,
    },
    {
      name: 'Neon',
      lang: 'en',
      game: 'cyberpunk',
      paidOn: '2026-02-01',
      attrs: { color: 'Red', cost: 4, sell: true },
      price: price(null),
    },
    { name: 'Chrom', lang: 'fr', game: 'cyberpunk', attrs: { color: 'Purple', sell: false }, price: price(2000) },
  );
  const cases: [string, Filter, number[]][] = [
    ['option in', { field: 'lang', op: 'in', values: ['de', 'ja'] }, [1, 2]],
    ['option notIn', { field: 'lang', op: 'notIn', values: ['de', 'ja'] }, [3, 4]],
    ['option in, no value', { field: 'location', op: 'in', values: ['', 'Ordner 1'] }, [1, 2, 3, 4]],
    ['option notIn, no value', { field: 'location', op: 'notIn', values: [''] }, [1]],
    ['option notIn keeps rows without value', { field: 'location', op: 'notIn', values: ['Ordner 1'] }, [2, 3, 4]],
    ['option known', { field: 'location', op: 'known', known: true }, [1]],
    ['option unknown, blanks are no value', { field: 'location', op: 'known', known: false }, [2, 3, 4]],
    ['text in uses the German name', { field: 'name', op: 'in', values: ['Glutdrache'] }, [2]],
    ['text notIn', { field: 'name', op: 'notIn', values: ['Glutdrache'] }, [1, 3, 4]],
    ['text known', { field: 'note', op: 'known', known: true }, []],
    ['options in', { field: 'pokemon.types', op: 'in', values: ['Water', 'Grass'] }, [1]],
    ['options in, no value', { field: 'pokemon.types', op: 'in', values: [''] }, [2, 3, 4]],
    ['options notIn', { field: 'pokemon.types', op: 'notIn', values: ['Fire'] }, [2, 3, 4]],
    ['options known', { field: 'pokemon.types', op: 'known', known: true }, [1]],
    ['flag true', { field: 'cyberpunk.sell', op: 'in', values: ['true'] }, [3]],
    ['flag false', { field: 'cyberpunk.sell', op: 'in', values: ['false'] }, [4]],
    ['flag notIn', { field: 'cyberpunk.sell', op: 'notIn', values: ['true'] }, [1, 2, 4]],
    ['flag unknown', { field: 'cyberpunk.sell', op: 'known', known: false }, [1, 2]],
    ['photo', { field: 'photo', op: 'in', values: ['false'] }, [2, 3, 4]],
    ['money range includes both ends', { field: 'price', op: 'range', min: 499, max: 500 }, [1, 2]],
    ['money from', { field: 'price', op: 'range', min: 500, max: null }, [2, 4]],
    ['money up to, never without price', { field: 'price', op: 'range', min: null, max: 500 }, [1, 2]],
    ['value counts all pieces', { field: 'value', op: 'range', min: 1500, max: 1500 }, [2]],
    ['money unknown', { field: 'price', op: 'known', known: false }, [3]],
    ['number range', { field: 'pokemon.hp', op: 'range', min: 60, max: 60 }, [1]],
    ['number known', { field: 'cyberpunk.cost', op: 'known', known: true }, [3]],
    ['days include both ends', { field: 'paidOn', op: 'days', from: '2026-01-31', to: '2026-02-01' }, [1, 3]],
    ['days since', { field: 'paidOn', op: 'days', from: '2026-02-01', to: null }, [3]],
    ['days until', { field: 'paidOn', op: 'days', from: null, to: '2026-01-31' }, [1]],
    ['days unknown', { field: 'paidOn', op: 'known', known: false }, [2, 4]],
  ];
  test.each(cases)('%s', (_, filter, expected) => expect(ids(run(rows, { filters: [filter] }).rows)).toEqual(expected));

  const inactive: [string, Filter][] = [
    ['nothing ticked', { field: 'lang', op: 'in', values: [] }],
    ['no limits', { field: 'price', op: 'range', min: null, max: null }],
    ['no days', { field: 'paidOn', op: 'days', from: null, to: null }],
    ['unknown field', { field: 'magic.color', op: 'in', values: ['Red'] }],
    ['operation that does not suit the kind', { field: 'lang', op: 'range', min: 1, max: 2 }],
    ['list on an amount', { field: 'price', op: 'in', values: ['500'] }],
  ];
  test.each(inactive)('%s does not filter', (_, filter) => {
    expect(run(rows, { filters: [filter] }).rows).toHaveLength(4);
  });

  test('all filters must match', () => {
    const filters: Filter[] = [
      { field: 'game', op: 'in', values: ['cyberpunk'] },
      { field: 'price', op: 'known', known: true },
    ];
    expect(ids(run(rows, { filters }).rows)).toEqual([4]);
  });
  test('uses the day in Berlin for the day of adding', () => {
    const late = rowsOf({ addedAt: '2026-11-30T23:30:00.000Z' }, { addedAt: '2026-06-30T21:59:00.000Z' });
    const since: Filter = { field: 'addedAt', op: 'days', from: '2026-12-01', to: null };
    expect(ids(run(late, { filters: [since] }).rows)).toEqual([1]);
    expect(
      run(late, { groupBy: ['addedAt'], sort: [{ field: 'addedAt', dir: 'asc' }] }).groups.map((g) => g.label),
    ).toEqual(['Juni 2026', 'Dezember 2026']);
  });
});

test('the last days are counted from the day of the report, not from the day it was saved', () => {
  const rows = rowsOf({ paidOn: '2026-11-29' }, { paidOn: '2026-11-30' }, { paidOn: '2026-12-29' }, { paidOn: null });
  const recent = config({ filters: [{ field: 'paidOn', op: 'last', days: 30 }] });
  const on = (day: string) => ids(runReport(rows, recent, fields, day).rows);
  expect(on('2026-12-29')).toEqual([2, 3]);
  expect(on('2027-01-10')).toEqual([3]);
  expect(on('2027-02-07')).toEqual([]);
});

describe('search', () => {
  const rows = rowsOf(
    { name: 'リザ', nameAlt: 'Glutdrache', number: '012/088' },
    { name: 'Pokémon-Center', location: 'Vitrine', number: '7' },
    { name: 'Ärger', artist: 'Mika Muster', variant: 'Reverse Holo' },
    { name: 'Mega-Lohgock ex', nameAlt: 'Ho-Oh', set: { ...rowsOf({})[0]!.set, code: 'S-P' }, number: '014/S-P' },
  );
  test.each([
    ['mega lohgock-ex', [4]],
    ['mega-lohgock-ex', [4]],
    ['hooh', [4]],
    ['s-p 14', [4]],
    ['pokemon center', [2]],
    ['pokemoncenter', [2]],
    ['glut', [1]],
    ['リザ', [1]],
    ['glut 12', [1]],
    ['pokemon', [2]],
    ['  VITRINE ', [2]],
    ['arger reverse', [3]],
    ['glut vitrine', []],
    ['', [1, 2, 3, 4]],
    ['tst', [1, 2, 3]],
  ])('%s', (search, expected) => expect(ids(run(rows, { search }).rows)).toEqual(expected));
});

describe('sealed products', () => {
  const rows = [
    sampleRow({ id: 1, quantity: 3, price: price(500) }),
    sampleProduct({ id: 2, quantity: 2, price: price(6000) }),
    sampleProduct({ id: 3, product: 'display', condition: 'OPENED', price: price(null) }),
    sampleRow({ id: 4, condition: 'PO', price: price(100) }),
    sampleProduct({ id: 5, product: 'display', condition: 'DAMAGED', lang: 'en', price: price(9000) }),
  ];

  test('have a group of their own beside the cards', () => {
    const { groups, totals } = run(rows, { groupBy: ['kind', 'product'] });
    expect(groups.map((g) => [g.label, g.totals.pieces, g.totals.value])).toEqual([
      ['Produkte', 4, 21000],
      ['Karten', 4, 1600],
    ]);
    expect(groups.map((g) => outline(g.children))).toEqual([
      [
        ['Top-Trainer-Box', 2],
        ['Display', 2],
      ],
      [['Karten', 4]],
    ]);
    expect(totals).toMatchObject({ pieces: 8, cards: 4, products: 4, value: 22600, withoutPrice: 1 });
  });

  test.each<[string, Filter, number[]]>([
    ['cards only', { field: 'kind', op: 'in', values: ['card'] }, [1, 4]],
    ['products only', { field: 'kind', op: 'in', values: ['product'] }, [2, 3, 5]],
    ['one type', { field: 'product', op: 'in', values: ['etb'] }, [2]],
    ['any type', { field: 'product', op: 'known', known: true }, [2, 3, 5]],
    ['sealed ones', { field: 'condition', op: 'in', values: ['SEALED', 'NM'] }, [1, 2]],
  ])('are found by %s', (_, filter, expected) => expect(ids(run(rows, { filters: [filter] }).rows)).toEqual(expected));

  test.each([
    ['etb', [2]],
    ['trainerbox de', []],
    ['testset trainer-box', [2]],
    ['booster box', [3, 5]],
    ['testset', [1, 2, 3, 4, 5]],
  ])('are found by what people call them: %s', (search, expected) =>
    expect(ids(run(rows, { search }).rows)).toEqual(expected),
  );

  test('follow the cards in the order of conditions', () => {
    expect(ids(run(rows, { sort: [{ field: 'condition', dir: 'asc' }] }).rows)).toEqual([1, 4, 2, 5, 3]);
  });

  test('belong to every report that says nothing about them', () => {
    const saved = { filters: [{ field: 'lang', op: 'in' as const, values: ['de'] }], groupBy: ['set'] };
    expect(run(rows, saved).totals).toMatchObject({ cards: 4, products: 3, value: 13600 });
    expect(run([rows[0]!, rows[3]!], saved).totals).toMatchObject({ cards: 4, products: 0, value: 1600 });
  });
});

describe('sorting', () => {
  const by = (rows: CollectionRow[], field: string, dir: 'asc' | 'desc') =>
    ids(run(rows, { sort: [{ field, dir }] }).rows);

  test('sorts names the German way and Japanese cards by their German name', () => {
    const rows = rowsOf(
      { name: 'Zahn' },
      { name: 'Birne' },
      { name: 'Äpfel' },
      { name: 'リザ', nameAlt: 'Glut' },
      { name: 'apfel' },
    );
    expect(by(rows, 'name', 'asc')).toEqual([5, 3, 2, 4, 1]);
    expect(by(rows, 'name', 'desc')).toEqual([1, 4, 2, 3, 5]);
  });
  test('sorts numbers inside text naturally', () => {
    const rows = rowsOf({ location: 'Ordner 10' }, { location: 'Ordner 2' }, { location: 'Ordner 1' });
    expect(by(rows, 'location', 'asc')).toEqual([3, 2, 1]);
    const numbers = rowsOf({ number: '10' }, { number: '2' }, { number: 'TG01' }, { number: null }, { number: '005' });
    expect(by(numbers, 'number', 'asc')).toEqual([2, 5, 1, 3, 4]);
    expect(by(numbers, 'number', 'desc')).toEqual([3, 1, 5, 2, 4]);
    const grades = rowsOf({ grader: 'PSA', grade: '10' }, { grader: 'PSA', grade: '9' }, {});
    expect(by(grades, 'grading', 'desc')).toEqual([1, 2, 3]);
  });
  test('puts missing values last in both directions', () => {
    const money = rowsOf({ price: price(null) }, { price: price(100) }, { price: price(300) }, { price: price(0) });
    expect(by(money, 'value', 'asc')).toEqual([4, 2, 3, 1]);
    expect(by(money, 'value', 'desc')).toEqual([3, 2, 4, 1]);
    const days = rowsOf({}, { paidOn: '2026-02-01' }, { paidOn: '2025-12-31' });
    expect(by(days, 'paidOn', 'asc')).toEqual([3, 2, 1]);
    expect(by(days, 'paidOn', 'desc')).toEqual([2, 3, 1]);
    const text = rowsOf({}, { location: 'B' }, { location: 'A' });
    expect(by(text, 'location', 'asc')).toEqual([3, 2, 1]);
    expect(by(text, 'location', 'desc')).toEqual([2, 3, 1]);
  });
  test('puts cards that were added on the same day in the order they came', () => {
    const rows = rowsOf(
      { addedAt: '2026-12-01T18:05:00.000Z' },
      { addedAt: '2026-12-01T18:20:00.000Z' },
      { addedAt: '2026-12-01T09:00:00.000Z' },
      { addedAt: '2026-12-02T07:00:00.000Z' },
    );
    expect(by(rows, 'addedAt', 'desc')).toEqual([4, 2, 1, 3]);
    expect(by(rows, 'addedAt', 'asc')).toEqual([3, 1, 2, 4]);
  });
  test('sorts within a day by the next key first, and only then by the time', () => {
    const rows = rowsOf(
      { addedAt: '2026-12-01T18:05:00.000Z', quantity: 1 },
      { addedAt: '2026-12-01T18:20:00.000Z', quantity: 1 },
      { addedAt: '2026-12-01T09:00:00.000Z', quantity: 3 },
      { addedAt: '2026-12-02T07:00:00.000Z', quantity: 2 },
    );
    const sort: ReportConfig['sort'] = [
      { field: 'addedAt', dir: 'desc' },
      { field: 'quantity', dir: 'desc' },
    ];
    expect(ids(run(rows, { sort }).rows)).toEqual([4, 3, 2, 1]);
  });
  test('sorts scales by rank, not by letters', () => {
    const rows = rowsOf({ condition: 'EX' }, { condition: 'PO' }, { condition: 'MT' });
    expect(by(rows, 'condition', 'asc')).toEqual([3, 1, 2]);
    const rare = rowsOf({ rarity: 'Selten', rarityRank: 3 }, { rarity: 'Häufig', rarityRank: 1 }, { rarity: null });
    expect(by(rare, 'rarity', 'desc')).toEqual([1, 2, 3]);
  });
  test('uses several keys and keeps the order of equal rows', () => {
    const rows = rowsOf(
      { lang: 'ja' },
      { lang: 'de', quantity: 2 },
      { lang: 'ja', quantity: 5 },
      { lang: 'de', quantity: 2 },
    );
    const sort: ReportConfig['sort'] = [
      { field: 'lang', dir: 'asc' },
      { field: 'nonsense', dir: 'asc' },
      { field: 'quantity', dir: 'desc' },
    ];
    expect(ids(run(rows, { sort }).rows)).toEqual([2, 4, 3, 1]);
    expect(by(rows, 'set', 'desc')).toEqual([1, 2, 3, 4]);
  });
  test('leaves the given rows alone', () => {
    const rows = rowsOf({ quantity: 1 }, { quantity: 2 });
    run(rows, { sort: [{ field: 'quantity', dir: 'desc' }] });
    expect(ids(rows)).toEqual([1, 2]);
  });
});

describe('totals', () => {
  test('an empty collection is worth nothing, without errors', () => {
    const { totals, rows, groups } = run([], { groupBy: ['set', 'lang'], sort: [{ field: 'name', dir: 'asc' }] });
    expect(rows).toEqual([]);
    expect(groups).toEqual([]);
    expect(totals).toMatchObject({ pieces: 0, distinct: 0, value: 0, withoutPrice: 0, gainPercent: null });
  });
  test('reports pieces without a price instead of counting them as zero', () => {
    const rows = rowsOf({ quantity: 2, price: price(500) }, { quantity: 3, lang: 'ja', price: price(null, ['offer']) });
    const { totals, groups } = run(rows, { groupBy: ['lang'] });
    expect(totals).toMatchObject({ pieces: 5, value: 1000, withoutPrice: 3 });
    expect(groups.map((g) => [g.label, g.totals.value, g.totals.withoutPrice, g.shareOfAll])).toEqual([
      ['Deutsch', 1000, 0, 1],
      ['Japanisch', null, 3, null],
    ]);
  });
  test('gain covers only pieces with price and purchase price, and says how many', () => {
    const rows = rowsOf(
      { quantity: 2, price: price(500), paid: 200 },
      { quantity: 1, price: price(9000) },
      { quantity: 4, price: price(null), paid: 1000 },
      { quantity: 1, price: price(100), paid: 0 },
    );
    expect(run(rows).totals).toMatchObject({
      paid: 4400,
      paidPieces: 7,
      gain: 700,
      gainPieces: 3,
      gainPercent: 175,
    });
    expect(run(rows.slice(1, 3)).totals).toMatchObject({ paid: 4000, gain: null, gainPieces: 0, gainPercent: null });
    expect(run(rows.slice(1, 2)).totals.paid).toBe(null);
    expect(run(rows.slice(3)).totals).toMatchObject({ gain: 100, gainPercent: null });
  });
  test('says how much of the value is estimated', () => {
    const rows = rowsOf({ quantity: 2, price: price(300, ['estimate', 'thin']) }, { price: price(100, ['old']) });
    expect(run(rows).totals).toMatchObject({ value: 700, estimated: 600 });
  });
  test('adds up changes for all pieces', () => {
    const rows = rowsOf({ quantity: 3, change30: -50, change7: 10 }, { change30: 20 }, {});
    expect(run(rows).totals).toMatchObject({ change7: 30, change30: -130 });
    expect(run(rows.slice(2)).totals.change30).toBe(null);
  });
  test('counts a card once, whatever its variant and condition, but every language', () => {
    const rows = rowsOf({}, { variantKey: 'holo' }, { condition: 'PO' }, { lang: 'fr' }, { printKey: 'x' });
    expect(run(rows).totals.distinct).toBe(3);
  });
});

describe('groups', () => {
  test('shows a card with two types in both groups and counts it once above', () => {
    const rows = rowsOf(
      { attrs: { types: ['Fire', 'Water'] }, price: price(1000) },
      { attrs: { types: ['Fire', 'Fire'] }, price: price(500) },
      { attrs: {}, price: price(100) },
    );
    const filters: Filter[] = [{ field: 'pokemon.types', op: 'in', values: ['Fire', 'Water'] }];
    const both = run(rows, { groupBy: ['pokemon.types'], filters });
    expect(both.rows).toHaveLength(2);
    expect(both.totals.value).toBe(1500);
    const { totals, groups } = run(rows, { groupBy: ['game', 'pokemon.types'] });
    expect(totals.value).toBe(1600);
    expect(groups[0]!.totals.value).toBe(1600);
    expect(groups[0]!.children.map((g) => [g.label, g.totals.value, ids(g.rows)])).toEqual([
      ['Feuer', 1500, [1, 2]],
      ['Wasser', 1000, [1]],
      ['Ohne Typ', 100, [3]],
    ]);
  });
  test('sorts groups by value, or by their own field when that is a sort key', () => {
    const rows = rowsOf(
      { lang: 'de', price: price(100), quantity: 9 },
      { lang: 'en', price: price(5000) },
      { lang: 'ja', price: price(null) },
      { lang: 'fr', price: price(2000) },
    );
    const labels = (sort: ReportConfig['sort']) => run(rows, { groupBy: ['lang'], sort }).groups.map((g) => g.label);
    const byValue = ['Englisch', 'Französisch', 'Deutsch', 'Japanisch'];
    expect(labels([])).toEqual(byValue);
    expect(labels([{ field: 'name', dir: 'asc' }])).toEqual(byValue);
    expect(labels([{ field: 'lang', dir: 'asc' }])).toEqual(['Deutsch', 'Englisch', 'Französisch', 'Japanisch']);
    expect(labels([{ field: 'lang', dir: 'desc' }])).toEqual(['Japanisch', 'Französisch', 'Englisch', 'Deutsch']);
    expect(labels([{ field: 'value', dir: 'asc' }])).toEqual(['Deutsch', 'Französisch', 'Englisch', 'Japanisch']);
    expect(labels([{ field: 'quantity', dir: 'desc' }])[0]).toBe('Deutsch');
  });
  test('names groups without a value', () => {
    const rows = rowsOf({ price: price(null), rarity: null, artist: null, set: { ...sampleRow().set, series: null } });
    const label = (field: string) => run(rows, { groupBy: [field] }).groups[0]!.label;
    expect(['location', 'price', 'paidOn', 'grading', 'rarity', 'series', 'paid', 'priceOrigin'].map(label)).toEqual([
      'Ohne Lagerort',
      'Ohne Preis',
      'Ohne Kaufdatum',
      'Ungegradet',
      'Ohne Seltenheit',
      'Ohne Serie',
      'Ohne Kaufpreis',
      'Ohne Preis',
    ]);
  });
  test('keeps the group without a value last when sorted by its own field', () => {
    const rows = rowsOf({}, { location: 'A' }, { location: 'B' });
    const order = (dir: 'asc' | 'desc') =>
      run(rows, { groupBy: ['location'], sort: [{ field: 'location', dir }] }).groups.map((g) => g.label);
    expect(order('asc')).toEqual(['A', 'B', 'Ohne Lagerort']);
    expect(order('desc')).toEqual(['B', 'A', 'Ohne Lagerort']);
  });
  test('puts prices into bands at their exact limits', () => {
    const values = [0, 99, 100, 499, 500, 1999, 2000, 4999, 5000, 9999, 10000, 49999, 50000, 900000, null];
    const rows = rowsOf(...values.map((value) => ({ price: price(value) })));
    const { groups } = run(rows, { groupBy: ['price'], sort: [{ field: 'price', dir: 'asc' }] });
    expect(outline(groups)).toEqual([
      ['unter 1 €', 2],
      ['1 bis 5 €', 2],
      ['5 bis 20 €', 2],
      ['20 bis 50 €', 2],
      ['50 bis 100 €', 2],
      ['100 bis 500 €', 2],
      ['ab 500 €', 2],
      ['Ohne Preis', 1],
    ]);
  });
  test('groups days by month and by year', () => {
    const rows = rowsOf(
      { paidOn: '2025-12-31' },
      { paidOn: '2026-01-01' },
      { paidOn: '2026-01-31', quantity: 2 },
      { paidOn: null },
    );
    const { groups } = run(rows, { groupBy: ['paidYear', 'paidOn'], sort: [{ field: 'paidOn', dir: 'desc' }] });
    expect(groups.map((g) => [g.label, outline(g.children)])).toEqual([
      ['2026', [['Januar 2026', 3]]],
      ['2025', [['Dezember 2025', 1]]],
      ['Ohne Kaufdatum', [['Ohne Kaufdatum', 1]]],
    ]);
  });
  test('groups plain numbers by value', () => {
    const rows = rowsOf({ quantity: 10 }, { quantity: 2 }, { quantity: 2 });
    const { groups } = run(rows, { groupBy: ['quantity'], sort: [{ field: 'quantity', dir: 'asc' }] });
    expect(outline(groups)).toEqual([
      ['Stückzahl: 2', 4],
      ['Stückzahl: 10', 10],
    ]);
  });
  test('tells sets of the same name apart, but only where needed', () => {
    const set = (key: string) => ({ ...sampleRow().set, key });
    const rows = rowsOf({ set: set('de') }, { set: set('en'), lang: 'en' }, { set: { ...set('x'), name: 'Anderes' } });
    expect(run(rows, { groupBy: ['set'] }).groups.map((g) => g.label)).toEqual([
      'Anderes',
      'Testset (Deutsch)',
      'Testset (Englisch)',
    ]);
    const nested = run(rows, { groupBy: ['lang', 'set'] }).groups;
    expect(nested.flatMap((g) => g.children.map((c) => c.label)).sort()).toEqual(['Anderes', 'Testset', 'Testset']);
  });
  test('ignores unknown, repeated and ungroupable fields and stops at four levels', () => {
    const groupBy = ['gone.color', 'lang', 'lang', 'note', 'set', 'variant', 'condition', 'game'];
    const report = run(sampleRows(50), { groupBy });
    expect(report.levels.map((f) => f.id)).toEqual(['lang', 'set', 'variant', 'condition']);
    expect(run(sampleRows(50), { groupBy: ['gone'] }).groups).toEqual([]);
  });
  test('resolves columns and drops unknown ones', () => {
    expect(run([], { columns: ['name', 'gone', 'pokemon.hp', 'name'] }).columns.map((f) => f.id)).toEqual([
      'name',
      'pokemon.hp',
    ]);
  });
});

describe('random reports', () => {
  const rows = [
    ...sampleRows(600, 7),
    ...PRODUCTS.map((product, i) => sampleProduct({ id: 601 + i, product, quantity: 1 + (i % 3), paid: i * 100 })),
  ];
  const random = sampleRandom(42);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const groupable = fields.filter((f) => f.can.group);
  const sortable = fields.filter((f) => f.can.sort);
  const filters: Filter[] = [
    { field: 'lang', op: 'in', values: ['de', 'ja'] },
    { field: 'price', op: 'range', min: 100, max: 5000 },
    { field: 'location', op: 'notIn', values: ['Vitrine'] },
    { field: 'paid', op: 'known', known: true },
    { field: 'addedAt', op: 'days', from: '2025-06-01', to: null },
    { field: 'kind', op: 'in', values: ['product'] },
  ];
  const add = (list: Group[], pickFigure: (g: Group) => number | null) =>
    list.reduce((n, g) => n + (pickFigure(g) ?? 0), 0);

  test('leaves add up to the total and every group equals its own filter', () => {
    for (let round = 0; round < 150; round++) {
      const base = config({
        search: random() < 0.2 ? 'o' : '',
        filters: filters.filter(() => random() < 0.25),
        groupBy: Array.from({ length: 1 + Math.floor(random() * 4) }, () => pick(groupable).id),
        sort: Array.from({ length: Math.floor(random() * 3) }, () => ({
          field: pick(sortable).id,
          dir: pick(['asc', 'desc']),
        })),
      });
      const report = runReport(rows, base, fields);
      const { totals } = report;

      const priced = report.rows.filter((r) => r.price.value !== null);
      expect(totals.value ?? 0).toBe(priced.reduce((n, r) => n + r.price.value! * r.quantity, 0));
      expect(totals.withoutPrice).toBe(report.rows.reduce((n, r) => n + (r.price.value === null ? r.quantity : 0), 0));

      if (report.levels.every((f) => f.kind !== 'options')) {
        const ends = leaves(report.groups);
        expect(add(ends, (g) => g.totals.pieces)).toBe(totals.pieces);
        for (const key of ['value', 'withoutPrice', 'estimated', 'paid', 'gain', 'gainPieces', 'change30'] as const) {
          expect(add(ends, (g) => g.totals[key])).toBe(totals[key] ?? 0);
        }
        if (totals.value) expect(add(ends, (g) => g.shareOfAll)).toBeCloseTo(1, 9);
      }

      let level = report.groups;
      const path: Filter[] = [];
      while (level.length > 0) {
        const group = pick(level);
        path.push(group.filter);
        const drilled = runReport(rows, { ...base, groupBy: [], filters: [...base.filters, ...path] }, fields);
        expect(ids(drilled.rows)).toEqual(ids(group.rows));
        expect(drilled.totals).toEqual(group.totals);
        level = group.children;
      }
    }
  });
});

// Usually about 30 ms. The limit is far above, because other tests run at the same time.
test('10,000 rows are filtered, grouped on three levels and sorted without a noticeable wait', () => {
  const rows = sampleRows(10_000);
  const big = config({
    search: 'e',
    filters: [
      { field: 'condition', op: 'notIn', values: ['PO'] },
      { field: 'price', op: 'range', min: 5, max: null },
    ],
    groupBy: ['lang', 'set', 'rarity'],
    sort: [
      { field: 'name', dir: 'asc' },
      { field: 'value', dir: 'desc' },
    ],
  });
  const times = Array.from({ length: 7 }, () => {
    const start = performance.now();
    runReport(rows, big, fields);
    return performance.now() - start;
  });
  expect(Math.min(...times)).toBeLessThan(300);
});
