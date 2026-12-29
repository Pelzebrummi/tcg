import { expect, test } from 'vitest';
import type { TcgProduct } from '../lib/tcgcsv.ts';
import { attributesOf, finishOf, readName, readNumber } from './card.ts';

const product = (attributes: Record<string, string>, finishes: TcgProduct['finishes'] = []): TcgProduct => ({
  id: 1,
  name: 'X',
  hasImage: true,
  attributes: new Map(Object.entries(attributes)),
  finishes,
});

test('separates the name from stacked additions and keeps the stamps', () => {
  expect(readName('Kestrel - Last Call (Epic)')).toEqual({
    name: 'Kestrel - Last Call',
    parts: ['Kestrel', 'Last Call'],
    stamps: [],
  });
  expect(readName('Kestrel - Last Call (b) (ILegend) (007) (Brawl Champ)')).toEqual({
    name: 'Kestrel - Last Call',
    parts: ['Kestrel', 'Last Call'],
    stamps: ['Brawl Champ'],
  });
  expect(readName('Kestrel (Top 4) (Finalist)').stamps).toEqual(['Top 4', 'Finalist']);
  expect(readName("(Don't Look) Down (004A)")).toEqual({ name: "(Don't Look) Down", parts: [], stamps: [] });
  expect(readName('Half-Light')).toEqual({ name: 'Half-Light', parts: [], stamps: [] });
});

test('reads the number with the sign of the beta run', () => {
  expect(readNumber('B168')).toEqual({ printed: 'β168', card: '168' });
  expect(readNumber('β5a')).toEqual({ printed: 'β005a', card: '005a' });
  expect(readNumber('011')).toEqual({ printed: '011', card: '011' });
  expect(readNumber('4B')).toEqual({ printed: '004b', card: '004b' });
  for (const odd of ['', 'B', '1234', 'OP01-001', undefined]) expect(readNumber(odd)).toBeNull();
});

test('turns the attributes into facets', () => {
  const attributes = attributesOf(
    product({
      CardType: 'Unit',
      Color: 'Red',
      Cost: '05',
      Power: '6+',
      RAM: 'x2',
      Eddies: 'TRUE',
      Tags: 'Merc; Rocker;;Merc',
    }),
  );
  expect(attributes).toEqual({ color: 'Red', cost: 5, power: 6, ram: 2, sell: true, tags: ['Merc', 'Rocker'] });
  expect(attributesOf(product({ Eddies: 'true' })).sell).toBe(true);
  expect(attributesOf(product({ Eddies: 'FALSE' })).sell).toBe(false);
  expect(attributesOf(product({ Power: '+2' })).power).toBe(2);
  expect(attributesOf(product({}))).toEqual({});
});

test('a legend with cost 0 has no cost, because the card shows a dash', () => {
  expect(attributesOf(product({ CardType: 'Legend', Cost: '0' }))).not.toHaveProperty('cost');
  expect(attributesOf(product({ CardType: 'Legend', Cost: '5' })).cost).toBe(5);
  expect(attributesOf(product({ CardType: 'Program', Cost: '0' })).cost).toBe(0);
});

test('takes the finish from the published prices, else from the rarity', () => {
  expect(finishOf(product({ Rarity: 'NR' }, [{ sub: 'Normal', usd: 5 }]))).toEqual({
    foil: false,
    sub: 'Normal',
    usd: 5,
  });
  expect(finishOf(product({ Rarity: 'C' }, [{ sub: 'Foil', usd: null }]))).toEqual({
    foil: true,
    sub: 'Foil',
    usd: null,
  });
  expect(finishOf(product({ Rarity: 'UC' }))).toEqual({ foil: false, sub: 'Normal', usd: null });
  expect(finishOf(product({ Rarity: 'E' }))).toEqual({ foil: true, sub: 'Foil', usd: null });
  const both = [
    { sub: 'Normal', usd: 1 },
    { sub: 'Foil', usd: 9 },
  ];
  expect(finishOf(product({ Rarity: 'E' }, both)).sub).toBe('Foil');
  expect(finishOf(product({ Rarity: 'C' }, both)).sub).toBe('Normal');
});
