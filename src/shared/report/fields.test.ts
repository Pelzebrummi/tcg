import { describe, expect, test } from 'vitest';
import type { CollectionRow } from '../card.ts';
import type { GameMeta } from '../game.ts';
import { reportFields } from './fields.ts';
import { SAMPLE_GAMES, sampleProduct, sampleRow } from './sample.ts';
import { indexValues } from './values.ts';

const fields = reportFields(SAMPLE_GAMES);
const get = (id: string) => {
  const field = fields.find((f) => f.id === id);
  if (!field) throw new Error(`no field ${id}`);
  return field;
};
const show = (id: string, changes: Partial<CollectionRow> = {}) =>
  get(id).show(sampleRow(changes)).replaceAll('\u00a0', ' ');
const raw = (id: string, changes: Partial<CollectionRow> = {}) => get(id).raw(sampleRow(changes));
const none: CollectionRow['price'] = { value: null, origin: null, day: null, flags: ['offer'] };

describe('reportFields', () => {
  test('offers all common fields and the facets of every game', () => {
    const ids = fields.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    const common =
      'game kind product lang set series name number rarity category artist variant finish edition condition grading location quantity price value paid paidTotal gain gainPercent change7 change30 priceOrigin priceFlag priceDay released addedAt paidOn note photo ownPrice';
    expect(ids).toEqual(expect.arrayContaining(common.split(' ')));
    expect(fields.filter((f) => f.game === 'cyberpunk').map((f) => f.id)).toEqual([
      'cyberpunk.color',
      'cyberpunk.cost',
      'cyberpunk.sell',
    ]);
    expect(reportFields([]).some((f) => f.game)).toBe(false);
  });
  test('shows amounts for one piece and for all pieces', () => {
    const row = { quantity: 3, paid: 200, change30: -50 };
    expect(show('price', row)).toBe('5,00 €');
    expect(show('value', row)).toBe('15,00 €');
    expect(show('paidTotal', row)).toBe('6,00 €');
    expect(show('gain', row)).toBe('+9,00 €');
    expect(show('gainPercent', row)).toBe('+150 %');
    expect(show('change30', row)).toBe('-1,50 €');
    expect(raw('value', { ...row, quantity: 1000 })).toBe('5000,00');
    expect(raw('change30', row)).toBe('-1,50');
    expect(raw('gainPercent', { price: { ...none, value: 1000 }, paid: 300 })).toBe('233,3');
  });
  test('tells cards and products apart, also in rows from before there were any', () => {
    const { product: _, ...old } = sampleRow();
    const texts = (id: string, method: 'show' | 'raw') =>
      [sampleRow(), old as CollectionRow, sampleProduct()].map((row) => get(id)[method](row));
    expect(texts('kind', 'show')).toEqual(['Karte', 'Karte', 'Produkt']);
    expect(texts('kind', 'raw')).toEqual(['Karte', 'Karte', 'Produkt']);
    expect(texts('product', 'show')).toEqual(['–', '–', 'Top-Trainer-Box']);
    expect(texts('product', 'raw')).toEqual(['', '', 'Top-Trainer-Box']);
    expect(texts('condition', 'show')).toEqual(['Near Mint', 'Near Mint', 'Versiegelt']);
    expect(texts('number', 'show')).toEqual(['001/100', '001/100', '–']);
  });
  test('never shows a missing price as zero', () => {
    expect(show('price', { price: none })).toBe('kein Preis');
    expect(show('value', { price: none })).toBe('kein Preis');
    expect(raw('value', { price: none })).toBe('');
    expect(show('gain', { price: none, paid: 100 })).toBe('–');
    expect(show('gainPercent', { paid: 0 })).toBe('–');
    expect(show('priceFlag', { price: none })).toBe('Nur Angebote');
  });
  test('shows both names when the printed one is foreign', () => {
    expect(show('name', { name: 'リザ', nameAlt: 'Glut' })).toBe('Glut (リザ)');
    expect(show('name')).toBe('Flammpfote');
    expect(show('set', { set: { ...sampleRow().set, name: '始まり', nameAlt: 'Anfang' } })).toBe('Anfang (始まり)');
  });
  test('translates stored values and keeps unknown ones', () => {
    expect(show('pokemon.types', { attrs: { types: ['Fire', 'Cosmic'] } })).toBe('Feuer, Cosmic');
    expect(show('lang', { lang: 'ja' })).toBe('Japanisch');
    expect(show('lang', { lang: 'tlh' })).toBe('tlh');
    expect(show('category', { category: 'trainer' })).toBe('Trainer');
    expect(show('grading', { grader: 'PSA', grade: '10' })).toBe('PSA 10');
    expect(show('photo', { photo: 'x' })).toBe('ja');
    expect(show('cyberpunk.sell', { game: 'cyberpunk', attrs: { sell: false } })).toBe('nein');
  });
  test('names card types and languages as before when a further game calls them something else', () => {
    const further: GameMeta = {
      ...SAMPLE_GAMES[1]!,
      id: 'further',
      languages: [{ code: 'en', name: 'Amerikanisch', short: 'US' }],
      categories: { unit: 'Truppe' },
    };
    const all = reportFields([...SAMPLE_GAMES, further]);
    const rows = ['cyberpunk', 'further'].map((game) => sampleRow({ game, lang: 'en', category: 'unit' }));
    const category = all.find((field) => field.id === 'category')!;
    expect(rows.map(category.show)).toEqual(['Einheit', 'Truppe']);
    expect(rows.map(category.raw)).toEqual(['Einheit', 'Truppe']);
    expect(indexValues(rows, category).values.map(({ label }) => label)).toEqual(['Einheit', 'Truppe']);
    expect(all.find((field) => field.id === 'lang')!.show(rows[0]!)).toBe('Englisch');
  });
  test('reads facets only from cards of their game and only in the declared form', () => {
    expect(show('cyberpunk.cost', { attrs: { cost: 3 } })).toBe('–');
    expect(show('cyberpunk.cost', { game: 'cyberpunk', attrs: { cost: 3 } })).toBe('3');
    expect(show('cyberpunk.cost', { game: 'cyberpunk', attrs: { cost: 'X' } })).toBe('–');
    expect(show('pokemon.types', { attrs: { types: 'Fire' } })).toBe('Feuer');
  });
  test('shows days the German way', () => {
    expect(show('released')).toBe('27.03.2026');
    expect(raw('paidOn', { paidOn: '2026-01-02' })).toBe('02.01.2026');
  });
  test.each([
    ['2026-12-31T23:30:00.000Z', '01.01.2027'],
    ['2026-12-31T22:59:59.999Z', '31.12.2026'],
    ['2026-07-01T22:00:00.000Z', '02.07.2026'],
    ['2026-07-01T21:59:59.999Z', '01.07.2026'],
    ['2026-07-01T00:00:00.000Z', '01.07.2026'],
  ])('uses the calendar day in Berlin for %s', (addedAt, expected) => {
    expect(show('addedAt', { addedAt })).toBe(expected);
  });
});
