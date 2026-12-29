import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { dayNumber } from '#shared/days.ts';
import type { RawPrice } from '#shared/valuation.ts';
import { sampleGame, type TestWork, testWork } from '../jobs/testing.ts';
import { writePrices } from './store.ts';

const NONE: RawPrice = { trend: null, avg7: null, avg30: null, avg: null, low: null };
const flat = (cents: number): RawPrice => ({ trend: cents, avg7: cents, avg30: cents, avg: cents, low: cents });

let work: TestWork;
beforeEach(() => {
  work = testWork({ get: async () => new Response(), download: async () => {} }, sampleGame());
});
afterEach(() => work.close());

const store = (day: string, raw: RawPrice) => writePrices(work.db, 'cardmarket', day, [{ product: 7, sub: '', raw }]);
const current = () => work.db.prepare('SELECT * FROM price WHERE product = 7').get();
const history = () =>
  work.db.prepare('SELECT day, value FROM price_day WHERE product = 7 ORDER BY day').raw().all() as [number, number][];

describe('current price', () => {
  test('keeps the last value when there is none today, but shows today’s figures', () => {
    store('2026-12-01', { ...flat(450), low: 300 });
    store('2026-12-02', { ...NONE, low: 9900 });
    expect(current()).toMatchObject({
      day: '2026-12-02',
      trend: null,
      low: 9900,
      value: 450,
      value_day: '2026-12-01',
      flags: 'offer',
    });
  });

  test('holds an absurd jump back for a week and then believes it', () => {
    store('2026-12-01', flat(5000));
    store('2026-12-02', flat(2));
    expect(current()).toMatchObject({ value: 5000, value_day: '2026-12-01', trend: 2, flags: 'held' });
    store('2026-12-08', flat(2));
    expect(current()).toMatchObject({ value: 5000, value_day: '2026-12-01' });
    store('2026-12-09', flat(2));
    expect(current()).toMatchObject({ value: 2, value_day: '2026-12-09', flags: '' });
  });

  test('joins several flags with commas and leaves products without any figure out', () => {
    store('2026-12-01', { ...NONE, trend: 100, avg7: 500 });
    expect(current()).toMatchObject({ value: 100, flags: 'thin' });
    writePrices(work.db, 'cardmarket', '2026-12-01', [{ product: 8, sub: 'alt', raw: NONE }]);
    expect(work.db.prepare('SELECT count(*) FROM price').pluck().get()).toBe(1);
  });
});

describe('history', () => {
  test('gets a row only for a change of more than one percent', () => {
    store('2026-12-01', flat(1000));
    store('2026-12-02', flat(1010));
    store('2026-12-03', flat(1011));
    store('2026-12-04', flat(1005));
    store('2026-12-05', flat(1000));
    expect(history()).toEqual([
      [dayNumber('2026-12-01'), 1000],
      [dayNumber('2026-12-03'), 1011],
      [dayNumber('2026-12-05'), 1000],
    ]);
  });

  test('ignores cheap cards but records the day a card becomes cheap', () => {
    store('2026-12-01', flat(49));
    store('2026-12-02', flat(50));
    store('2026-12-03', flat(30));
    store('2026-12-04', flat(20));
    expect(history().map(([, value]) => value)).toEqual([50, 30]);
  });

  test('has no row for a held or missing value', () => {
    store('2026-12-01', flat(5000));
    store('2026-12-02', flat(2));
    store('2026-12-03', NONE);
    expect(history()).toHaveLength(1);
  });
});
