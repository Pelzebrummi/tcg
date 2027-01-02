import { describe, expect, test } from 'vitest';
import { DEFAULT_FACTORS } from './conditions.ts';
import { addDays, berlinTime, dayFromNumber, dayNumber, dayOf, daysBetween, formatDay, isDay } from './days.ts';
import { centsOf, formatChange, formatMoney, formatPlain, parseMoney } from './money.ts';
import { cardName, fullCardName, fullSetName, setName } from './names.ts';
import { fold, numberSort, shortNumber } from './text.ts';
import { holdBack, marketValue, type RawPrice, shareOf, type Valued } from './valuation.ts';

const raw = (r: Partial<RawPrice>): RawPrice => ({ trend: null, avg7: null, avg30: null, avg: null, low: null, ...r });

describe('days', () => {
  test('uses the calendar day in Berlin', () => {
    expect(dayOf(new Date('2026-12-29T22:59:00Z'))).toBe('2026-12-29');
    expect(dayOf(new Date('2026-12-29T23:30:00Z'))).toBe('2026-12-30');
    expect(dayOf(new Date('2026-07-01T22:30:00Z'))).toBe('2026-07-02');
    expect(berlinTime(new Date('2026-12-29T03:30:00Z'))).toEqual({ day: '2026-12-29', hour: 4, minute: 30 });
    expect(berlinTime(new Date('2026-12-29T23:05:00Z'))).toEqual({ day: '2026-12-30', hour: 0, minute: 5 });
  });
  test('calculates across months and years', () => {
    expect(addDays('2026-12-29', 5)).toBe('2027-01-03');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(daysBetween('2026-12-29', '2027-01-03')).toBe(5);
    expect(dayFromNumber(dayNumber('2026-12-29'))).toBe('2026-12-29');
  });
  test('recognises valid days only', () => {
    expect(isDay('2026-02-29')).toBe(false);
    expect(isDay('2028-02-29')).toBe(true);
    expect(isDay('29.12.2026')).toBe(false);
    expect(formatDay('2026-12-29')).toBe('29.12.2026');
  });
});

describe('money', () => {
  test.each([
    ['1.234,50', 123450],
    ['1234,5', 123450],
    ['12.50', 1250],
    ['12.5', 1250],
    ['1.234', 123400],
    ['1,234.50', 123450],
    ['1.234.567', 123456700],
    [' 12 € ', 1200],
    ['0,05', 5],
    ['0', 0],
  ])('reads %s', (text, cents) => expect(parseMoney(text)).toBe(cents));
  test.each(['', 'abc', '-5', '1,234', '12,345', ',', '1,2,3', '1.2.3', '12.34.567', '1.234,5.6', '99999999999'])(
    'refuses %s',
    (text) => expect(parseMoney(text)).toBe(null),
  );
  test('writes German amounts', () => {
    expect(formatMoney(123450)).toBe('1.234,50\u00a0€');
    expect(formatPlain(123450)).toBe('1234,50');
    expect(formatChange(150)).toBe('+1,50\u00a0€');
    expect(formatChange(0)).toBe('0,00\u00a0€');
  });
  test('treats zero in price files as missing', () => {
    expect(centsOf(19.99)).toBe(1999);
    expect(centsOf(0)).toBe(null);
    expect(centsOf(null)).toBe(null);
    expect(centsOf(0.004)).toBe(1);
  });
});

describe('text', () => {
  test('makes names comparable', () => {
    expect(fold('  Pokémon  Straße ')).toBe('pokemon strasse');
    expect(fold('Ｍｅｗ　ｅｘ')).toBe('mew ex');
    expect(fold('Farfetch’d')).toBe("farfetch'd");
    expect(fold('ガマゲロゲ')).toBe('ガマゲロゲ');
    expect(fold('Ärger')).toBe('arger');
  });
  test('shortens numbers the way people type them', () => {
    expect(shortNumber('012/088')).toBe('12');
    expect(shortNumber('TG05/TG30')).toBe('TG5');
    expect(shortNumber('005a')).toBe('5A');
    expect(shortNumber('β011')).toBe('Β11');
    expect(shortNumber('000')).toBe('0');
  });
  test('sorts numbers naturally', () => {
    const list = ['TG05', '10', '2', '005b', '005a', 'TG04/TG30', '102/102', '005'];
    expect(list.toSorted((a, b) => numberSort(a) - numberSort(b))).toEqual([
      '2',
      '005',
      '005a',
      '005b',
      '10',
      '102/102',
      'TG04/TG30',
      'TG05',
    ]);
    expect(numberSort(null)).toBeGreaterThan(numberSort('ZZZ999999'));
  });
  test('finds the number behind the code of a set', () => {
    expect(['OP01-004', 'BT1-010', 'GD01-001', '2EPD-EN010', 'BD/W54-012', 'OGN-012/298'].map(shortNumber)).toEqual([
      'OP01-4',
      'BT1-10',
      'GD01-1',
      '2EPD-EN10',
      'BD/W54-12',
      'OGN-12',
    ]);
    const list = ['OP01-120', 'OP01-025', 'OP01-004', 'OP01-024'];
    expect(list.toSorted((a, b) => numberSort(a) - numberSort(b))).toEqual([
      'OP01-004',
      'OP01-024',
      'OP01-025',
      'OP01-120',
    ]);
    // The search compares it with what is typed: 4 or 004.
    expect(numberSort('OP01-004')).toBe(numberSort('004'));
    expect(numberSort('BD/W54-004')).toBe(numberSort('004'));
    // One card of four parts, with four numbers.
    expect(shortNumber('057/S-P 058/S-P 059/S-P 060/S-P')).toBe('57');
    // Without a number behind the hyphen, or a digit before it, there is no such code.
    expect([shortNumber('012-A'), numberSort('012-A')]).toEqual(['12-A', numberSort('12')]);
    expect([shortNumber('S-P 007'), numberSort('S-P 007')]).toEqual(['S-P 7', numberSort('SP7')]);
  });
});

describe('marketValue', () => {
  test('takes the median, so one broken figure does no harm', () => {
    expect(marketValue(raw({ trend: 2, avg7: 510, avg30: 500 }))).toEqual({ value: 500, flags: ['thin'] });
    expect(marketValue(raw({ trend: 480, avg7: 510, avg30: 500 }))).toEqual({ value: 500, flags: [] });
  });
  test('takes the mean of two, or the lower one when they contradict each other', () => {
    expect(marketValue(raw({ trend: 100, avg30: 200 }))).toEqual({ value: 150, flags: [] });
    expect(marketValue(raw({ trend: 100, avg30: 301 }))).toEqual({ value: 100, flags: ['thin'] });
  });
  test('falls back to the overall average', () => {
    expect(marketValue(raw({ trend: 0, avg: 120 }))).toEqual({ value: 120, flags: [] });
  });
  test('measures the trend of a sealed product, which has no averages of 7 and 30 days, by the overall one', () => {
    expect(marketValue(raw({ trend: 425, avg: 3236, low: 2200 }))).toEqual({ value: 3236, flags: ['thin'] });
    expect(marketValue(raw({ trend: 2500, avg: 6000 }))).toEqual({ value: 2500, flags: ['thin'] });
    expect(marketValue(raw({ trend: 24261, avg: 150 }))).toEqual({ value: 24261, flags: ['thin'] });
    expect(marketValue(raw({ trend: 6000, avg: 5500 }))).toEqual({ value: 6000, flags: [] });
  });
  test('says so when the card is on offer for next to nothing', () => {
    const raw = { trend: 12375, avg7: 16803, avg30: 4107, avg: 9692, low: 10 };
    expect(marketValue(raw)).toEqual({ value: 12375, flags: ['high', 'thin'] });
    expect(marketValue({ ...raw, low: 248 })).toEqual({ value: 12375, flags: ['thin'] });
    expect(marketValue({ trend: 499, avg7: 499, avg30: 499, avg: 499, low: 2 }).flags).toEqual([]);
  });
  test('never takes an asking price for a value', () => {
    expect(marketValue(raw({ low: 1_500_000 }))).toEqual({ value: null, flags: ['offer'] });
    expect(marketValue(raw({}))).toEqual({ value: null, flags: [] });
  });
});

test('a deduction is only made where the market price counts for an ungraded card', () => {
  const factors = { on: true, percent: { ...DEFAULT_FACTORS, PL: 40 } };
  const played = { condition: 'PL', grader: null, ownPrice: null } as const;
  expect(shareOf(played, factors)).toBe(40);
  expect(shareOf(played, { ...factors, on: false })).toBe(100);
  expect(shareOf({ ...played, grader: 'PSA' }, factors)).toBe(100);
  expect(shareOf({ ...played, ownPrice: 300 }, factors)).toBe(100);
});

describe('holdBack', () => {
  const next = { value: 2, flags: [] };
  test('keeps the old value for a week when the new one is absurd', () => {
    expect(holdBack({ value: 5000, day: '2026-12-28' }, next, '2026-12-29')).toEqual({ value: 5000, flags: ['held'] });
    expect(holdBack({ value: 5000, day: '2026-12-28' }, { value: 25001, flags: [] }, '2026-12-29').value).toBe(5000);
    expect(holdBack({ value: 5000, day: '2026-12-20' }, next, '2026-12-29')).toEqual(next);
  });
  test('does not let a slip on a cheap card through either', () => {
    const slip: Valued = { value: 4150, flags: ['thin'] };
    expect(holdBack({ value: 60, day: '2026-12-28' }, slip, '2026-12-29')).toEqual({ value: 60, flags: ['held'] });
  });
  test('lets normal changes and small amounts pass', () => {
    expect(holdBack({ value: 5000, day: '2026-12-28' }, { value: 1000, flags: [] }, '2026-12-29').value).toBe(1000);
    expect(holdBack({ value: 499, day: '2026-12-28' }, next, '2026-12-29').value).toBe(2);
    expect(holdBack(null, next, '2026-12-29').value).toBe(2);
  });
  test('does not invent a value when there is none today', () => {
    expect(holdBack({ value: 5000, day: '2026-12-28' }, { value: null, flags: [] }, '2026-12-29').value).toBe(null);
  });
});

describe('names', () => {
  test('cards are called by their German or English name, sets as printed if that can be read', () => {
    const japanese = { name: 'リザードンex', nameAlt: 'Glurak ex' };
    expect([cardName(japanese), fullCardName(japanese)]).toEqual(['Glurak ex', 'Glurak ex (リザードンex)']);
    const german = { name: 'Glurak ex', nameAlt: null };
    expect([cardName(german), fullCardName(german)]).toEqual(['Glurak ex', 'Glurak ex']);
    const french = { name: 'Dracaufeu ex', nameAlt: 'Glurak ex' };
    expect(fullCardName(french)).toBe('Glurak ex (Dracaufeu ex)');
    const germanSet = { name: 'Ewige Rivalen', nameAlt: 'Destined Rivals' };
    expect([setName(germanSet), fullSetName(germanSet)]).toEqual(['Ewige Rivalen', 'Ewige Rivalen']);
    const koreanSet = { name: '니힐제로', nameAlt: 'Optimale Ordnung' };
    expect([setName(koreanSet), fullSetName(koreanSet)]).toEqual(['Optimale Ordnung', 'Optimale Ordnung (니힐제로)']);
    expect(setName({ name: '始まり', nameAlt: null })).toBe('始まり');
  });
});
