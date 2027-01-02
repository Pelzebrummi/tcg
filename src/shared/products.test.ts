import { describe, expect, test } from 'vitest';
import {
  ALL_CONDITIONS,
  CONDITIONS,
  conditionsFor,
  conditionText,
  DEFAULT_FACTORS,
  usualCondition,
} from './conditions.ts';
import { countKinds, kindsText, piecesText, productsText, shortPiecesText, unitsText, unitWord } from './counts.ts';
import { isProductType, kindWord, numberWord, PRODUCT_NAMES, PRODUCTS, productSort, searchWords } from './products.ts';
import { numberSort } from './text.ts';
import { hasMarketPrice, shareOf } from './valuation.ts';

describe('products', () => {
  test('every type has a German name', () => {
    expect(PRODUCTS.map((type) => PRODUCT_NAMES[type])).toEqual([
      'Display',
      'Booster',
      'Boosterbundle',
      'Top-Trainer-Box',
      'Blister',
      'Tin',
      'Box',
      'Deck',
      'Case',
      'Sonstiges',
    ]);
    expect(isProductType('etb')).toBe(true);
    expect(isProductType('NM')).toBe(false);
  });
  test('stand behind every printed number, in the order of their types', () => {
    expect(productSort('display')).toBeGreaterThan(numberSort('ZZZ999999z'));
    expect(PRODUCTS.map(productSort)).toEqual(PRODUCTS.map(productSort).toSorted((a, b) => a - b));
    expect(new Set(PRODUCTS.map(productSort)).size).toBe(PRODUCTS.length);
  });
  test('something without a type is a card, also when it was stored before there were products', () => {
    expect(kindWord({ product: 'tin' })).toBe('Produkt');
    expect(kindWord({ product: null })).toBe('Karte');
    expect(kindWord({})).toBe('Karte');
  });
  test('a single one has the gender of its word', () => {
    expect([1, 2].map((count) => numberWord(count, { product: null }))).toEqual(['eine', '2']);
    expect([1, 2].map((count) => numberWord(count, { product: 'tin' }))).toEqual(['eins', '2']);
  });
  test('are sealed as long as nobody says otherwise, whatever the usual condition of cards is', () => {
    expect(usualCondition('tin', { defaultCondition: 'EX' })).toBe('SEALED');
    expect(usualCondition(null, { defaultCondition: 'EX' })).toBe('EX');
  });
  test('are known by the words people use', () => {
    expect(searchWords('etb')).toEqual(expect.arrayContaining(['ETB', 'TTB', 'Trainerbox']));
    expect(searchWords('display')).toContain('Booster Box');
    expect(searchWords('other')).toEqual([]);
  });
});

describe('counts', () => {
  test('cards and products are never added up', () => {
    expect(piecesText({ cards: 12, products: 3 })).toBe('12 Karten und 3 Produkte');
    expect(piecesText({ cards: 1, products: 1 })).toBe('1 Karte und 1 Produkt');
    expect(piecesText({ cards: 0, products: 1234 })).toBe('1.234 Produkte');
    expect(piecesText({ cards: 7, products: 0 })).toBe('7 Karten');
    expect(piecesText({ cards: 0, products: 0 })).toBe('0 Karten');
    expect(productsText(1)).toBe('1 Produkt');
  });
  test('where there is no room for both words they are pieces', () => {
    expect(shortPiecesText({ cards: 12, products: 3 })).toBe('15 Stück');
    expect(shortPiecesText({ cards: 1200, products: 34 })).toBe('1.234 Stück');
    expect(shortPiecesText({ cards: 0, products: 1 })).toBe('1 Produkt');
    expect(shortPiecesText({ cards: 7, products: 0 })).toBe('7 Karten');
    expect(shortPiecesText({ cards: 0, products: 0 })).toBe('0 Karten');
  });
  test('every piece of an entry counts, for its own kind', () => {
    const entry = (product: 'etb' | null, quantity: number) => ({ product, quantity });
    expect(countKinds([])).toEqual({ cards: 0, products: 0 });
    expect(countKinds([entry(null, 3), entry('etb', 2), entry(null, 1)])).toEqual({ cards: 4, products: 2 });
  });
  test('a part of them is counted in pieces as soon as it can be both', () => {
    expect(unitsText(1234, { products: 0 })).toBe('1.234 Karten');
    expect(unitsText(1, { products: 0 })).toBe('1 Karte');
    expect(unitsText(15, { products: 3 })).toBe('15 Stück');
    expect([0, 3].map((products) => unitWord({ products }))).toEqual(['Karten', 'Stück']);
  });
  test('a heading names what is there', () => {
    expect(kindsText({ cards: 12, products: 3 })).toBe('Karten und Produkte');
    expect(kindsText({ cards: 0, products: 1 })).toBe('Produkte');
    expect(kindsText({ cards: 1, products: 0 })).toBe('Karten');
    expect(kindsText({ cards: 0, products: 0 })).toBe('Karten');
  });
});

describe('conditions', () => {
  test('products have a scale of their own', () => {
    expect(conditionsFor('etb')).toEqual(['SEALED', 'DAMAGED', 'OPENED']);
    expect(conditionsFor(null)).toBe(CONDITIONS);
    expect(ALL_CONDITIONS).toEqual([...CONDITIONS, 'SEALED', 'DAMAGED', 'OPENED']);
  });
  test('are written the way people know them', () => {
    expect(['NM', 'SEALED', 'DAMAGED', 'OPENED'].map((condition) => conditionText(condition as 'NM'))).toEqual([
      'NM',
      'Versiegelt',
      'Versiegelt mit Schäden',
      'Geöffnet',
    ]);
  });
  test('the market price is one for sealed goods', () => {
    const damaged = { condition: 'DAMAGED', grader: null, ownPrice: null } as const;
    expect(shareOf(damaged, { on: true, percent: DEFAULT_FACTORS })).toBe(80);
    expect(shareOf(damaged, { on: false, percent: DEFAULT_FACTORS })).toBe(100);
    expect(shareOf({ ...damaged, condition: 'SEALED' }, { on: true, percent: DEFAULT_FACTORS })).toBe(100);
    expect(ALL_CONDITIONS.filter((condition) => !hasMarketPrice(condition))).toEqual(['OPENED']);
  });
});
