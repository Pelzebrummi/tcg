import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { PriceConfig } from '#games/types.ts';
import { readPricesInfo } from '../jobs/info.ts';
import { type FakeInternet, fakeInternet, sampleGame, type TestWork, testWork } from '../jobs/testing.ts';
import { priceFileUrl } from './cardmarket.ts';
import { ECB_URL } from './ecb.ts';
import { runPrices } from './job.ts';

const FILE = priceFileUrl(6);
const TCG = 'https://tcgcsv.com/tcgplayer';

let web: FakeInternet;
let work: TestWork;
let now: Date;
const open = (prices: PriceConfig) => {
  work = testWork(web.net, sampleGame({ prices }), () => now);
};
beforeEach(async () => {
  web = await fakeInternet();
  now = new Date('2026-12-29T03:30:00Z');
});
afterEach(async () => {
  work.close();
  await web.close();
});

const EURO: PriceConfig = { cardmarket: { game: 6, alt: '-holo' }, tcgplayer: null };
const row = (idProduct: number, figure: number | null, more: Record<string, number | null> = {}) => ({
  idProduct,
  idCategory: 51,
  avg: figure,
  low: figure,
  trend: figure,
  avg1: 777,
  avg7: figure,
  avg30: figure,
  ...more,
});
const file = (createdAt: string, priceGuides: object[]) => JSON.stringify({ version: 1, createdAt, priceGuides });
const D28 = '2026-12-28T02:44:54+0100';
const D29 = '2026-12-29T02:44:54+0100';
const ten = (euros: number) => Array.from({ length: 10 }, (_, i) => row(i + 1, euros));
const price = (product: number, sub = '', source = 'cardmarket') =>
  work.db.prepare('SELECT * FROM price WHERE product = ? AND sub = ? AND source = ?').get(product, sub, source);
const everything = () =>
  JSON.stringify(['price', 'price_day', 'meta'].map((t) => work.db.prepare(`SELECT * FROM ${t}`).all()));

describe('Cardmarket', () => {
  beforeEach(() => open(EURO));

  test('stores figures in cents, 0 and null as no price, under the day of the file', async () => {
    web.pages.set(
      FILE,
      file(D29, [row(1, 19.99), row(2, 0), row(3, null), row(4, null, { avg: 1.2 }), row(5, null, { low: 15000 })]),
    );
    const result = await runPrices(work, []);
    expect(result).toEqual({ changed: true, message: '2 Preise vom 29.12.2026 übernommen.' });
    expect(price(1)).toMatchObject({
      day: '2026-12-29',
      trend: 1999,
      avg7: 1999,
      value: 1999,
      value_day: '2026-12-29',
    });
    expect(price(2)).toBeUndefined();
    expect(price(3)).toBeUndefined();
    expect(price(4)).toMatchObject({ avg: 120, value: 120, flags: '' });
    expect(price(5)).toMatchObject({ low: 1500000, value: null, value_day: null, flags: 'offer' });
    expect(readPricesInfo(work.db, 'pokemon')).toMatchObject({ day: '2026-12-29', file: { prices: 2 }, notes: [] });
  });

  test('does not take the least possible price for the trend of a sealed product', async () => {
    const sealed = (id: number, more: object) => ({ idProduct: id, trend: 0.02, avg: null, low: null, ...more });
    web.pages.set(
      FILE,
      file(D29, [row(1, 0.02), sealed(2, { avg: 57.5, low: 40 }), sealed(3, { low: 2250 }), sealed(4, {})]),
    );
    await runPrices(work, []);
    expect(price(1)).toMatchObject({ trend: 2, value: 2, flags: '' });
    expect(price(2)).toMatchObject({ trend: null, avg: 5750, value: 5750, flags: '' });
    expect(price(3)).toMatchObject({ trend: null, value: null, flags: 'offer' });
    expect(price(4)).toBeUndefined();
  });

  test('reads reverse holo from the suffixed columns only', async () => {
    web.pages.set(
      FILE,
      file(D29, [
        row(1, 5, { 'avg-holo': 9, 'low-holo': 6, 'trend-holo': 8, 'avg1-holo': 777, 'avg7-holo': 8, 'avg30-holo': 7 }),
        row(2, 5, { 'avg-holo': null, 'trend-holo': 0 }),
      ]),
    );
    await runPrices(work, []);
    expect(price(1)).toMatchObject({ trend: 500, value: 500 });
    expect(price(1, 'alt')).toMatchObject({ avg: 900, low: 600, trend: 800, avg7: 800, avg30: 700, value: 800 });
    expect(price(2, 'alt')).toBeUndefined();
  });

  test('refuses damaged, empty, foreign, older and shrunken files without changing anything', async () => {
    web.pages.set(FILE, file(D28, ten(5)));
    await runPrices(work, []);
    const before = everything();
    const refused = async (content: string, reason: string) => {
      web.pages.set(FILE, content);
      await expect(runPrices(work, [])).rejects.toThrow(reason);
      expect(everything()).toBe(before);
    };
    await refused(file(D29, ten(9)).slice(0, -20), 'unvollständig');
    await refused('', 'unvollständig');
    await refused('<Error><Code>AccessDenied</Code></Error>', 'unvollständig');
    await refused(JSON.stringify({ version: 2, createdAt: D29, priceGuides: ten(9) }), 'Aufbau');
    await refused(JSON.stringify({ version: 1, createdAt: 'gestern', priceGuides: ten(9) }), 'Aufbau');
    await refused(file(D29, []), 'keine Preise');
    // All products are there, but none was sold as far as this file knows.
    await refused(
      file(
        D29,
        ten(9).map(({ idProduct, low }) => ({ idProduct, low })),
      ),
      'keine Preise',
    );
    await refused(file('2026-12-27T02:44:54+0100', ten(9)), 'älter');
    await refused(file('2027-02-01T02:44:54+0100', ten(9)), 'Zukunft');
    await refused(file(D29, ten(9).slice(0, 6)), 'nur 6 statt bisher 10');
    web.pages.delete(FILE);
    await expect(runPrices(work, [])).rejects.toThrow('404');
    expect(everything()).toBe(before);
    web.pages.set(FILE, file(D29, ten(9).slice(0, 7)));
    expect((await runPrices(work, [])).changed).toBe(true);
  });

  test('refuses an empty first file', async () => {
    web.pages.set(FILE, file(D29, []));
    await expect(runPrices(work, [])).rejects.toThrow('keine Preise');
    expect(readPricesInfo(work.db, 'pokemon')).toBeNull();
  });

  test('treats the same file as success without work, with and without ETag', async () => {
    web.pages.set(FILE, file(D29, ten(5)));
    await runPrices(work, []);
    const before = everything();
    expect(await runPrices(work, [])).toEqual({
      changed: false,
      message: 'Die Preise sind auf dem neuesten Stand (29.12.2026).',
    });
    expect(everything()).toBe(before);

    web.pages.set(FILE, (request, response) => {
      response.setHeader('etag', '"b"');
      response.statusCode = request.headers['if-none-match'] === '"b"' ? 304 : 200;
      response.end(response.statusCode === 304 ? '' : file('2026-12-29T03:00:00+0100', ten(6)));
    });
    expect((await runPrices(work, [])).changed).toBe(true);
    expect((await runPrices(work, [])).changed).toBe(false);
    expect(price(1)).toMatchObject({ value: 600 });
  });

  test('keeps the value of a product that vanishes from the file', async () => {
    web.pages.set(FILE, file(D28, ten(5)));
    await runPrices(work, []);
    web.pages.set(FILE, file(D29, ten(6).slice(1)));
    await runPrices(work, []);
    expect(price(1)).toMatchObject({ value: 500, value_day: '2026-12-28' });
    expect(price(2)).toMatchObject({ value: 600, value_day: '2026-12-29' });
  });

  test('reports a transfer that breaks off', async () => {
    web.pages.set(FILE, (_request, response) => {
      response.setHeader('content-length', '1000');
      response.write('{"version":1');
      setTimeout(() => response.destroy(), 20);
    });
    await expect(runPrices(work, [])).rejects.toThrow('unterbrochen');
  });
});

const dollars = (rows: [number, string, number | null, number | null][]) =>
  JSON.stringify({
    success: true,
    results: rows.map(([productId, subTypeName, marketPrice, lowPrice]) => ({
      productId,
      subTypeName,
      marketPrice,
      lowPrice,
      highPrice: 9999,
    })),
  });
const groups = (list: [number, string][]) =>
  JSON.stringify({ results: list.map(([groupId, modifiedOn]) => ({ groupId, name: `G${groupId}`, modifiedOn })) });
const ecb = `<Cube time='2026-12-28'><Cube currency='USD' rate='1.0677'/></Cube>`;

describe('TCGplayer, loaded completely', () => {
  beforeEach(() => {
    open({ cardmarket: { game: 6, alt: '-foil' }, tcgplayer: { categories: [92], load: 'always' } });
    web.pages.set(FILE, file(D29, ten(5)));
    web.pages.set(ECB_URL, ecb);
    web.pages.set(
      `${TCG}/92/groups`,
      groups([
        [1, '2026-10-01T00:00:00'],
        [2, '2026-10-01T00:00:00'],
      ]),
    );
    web.pages.set(
      `${TCG}/92/1/prices`,
      dollars([
        [70, 'Foil', 10.68, 3],
        [71, 'Normal', null, 20],
      ]),
    );
    web.pages.set(`${TCG}/92/2/prices`, dollars([[72, 'Normal', 0, null]]));
  });

  test('converts the market price to euro cents; the lowest offer is no value', async () => {
    await runPrices(work, []);
    expect(price(70, 'Foil', 'tcgplayer')).toMatchObject({
      value: 1000,
      trend: 1000,
      low: 281,
      value_day: '2026-12-29',
    });
    expect(price(71, 'Normal', 'tcgplayer')).toMatchObject({ value: null, low: 1873, flags: 'offer' });
    expect(price(72, 'Normal', 'tcgplayer')).toBeUndefined();
  });

  test('a failure leaves the euro prices alone and is reported until it is over', async () => {
    web.pages.set(`${TCG}/92/2/prices`, (_request, response) => {
      response.statusCode = 503;
      response.end();
    });
    expect((await runPrices(work, [])).changed).toBe(true);
    expect(price(1)).toMatchObject({ value: 500 });
    expect(price(70, 'Foil', 'tcgplayer')).toMatchObject({ value: 1000 });
    expect(readPricesInfo(work.db, 'pokemon')?.notes).toEqual([
      expect.stringMatching(/^Die Dollarpreise sind unvollständig: .* antwortet mit Fehler 503\.$/),
    ]);
    web.pages.set(`${TCG}/92/2/prices`, dollars([[72, 'Normal', 1, null]]));
    await runPrices(work, []);
    expect(readPricesInfo(work.db, 'pokemon')?.notes).toEqual([]);
    expect(web.asked.filter((url) => url === `${TCG}/92/1/prices`)).toHaveLength(1);
  });

  test('a listed group without a file does not stop the others', async () => {
    web.pages.delete(`${TCG}/92/1/prices`);
    web.pages.set(`${TCG}/92/2/prices`, dollars([[72, 'Normal', 1, null]]));
    await runPrices(work, []);
    expect(price(72, 'Normal', 'tcgplayer')).toMatchObject({ value: 94 });
    expect(readPricesInfo(work.db, 'pokemon')?.notes).toEqual([]);
  });

  test('is still loaded when Cardmarket fails', async () => {
    web.pages.delete(FILE);
    await expect(runPrices(work, [])).rejects.toThrow('404');
    expect(price(70, 'Foil', 'tcgplayer')).toMatchObject({ value: 1000 });
  });
});

test('a game with dollar prices only succeeds and fails with them', async () => {
  open({ cardmarket: null, tcgplayer: { categories: [92], load: 'always' } });
  web.pages.set(ECB_URL, ecb);
  await expect(runPrices(work, [])).rejects.toThrow('404');
  expect(readPricesInfo(work.db, 'pokemon')).toBeNull();
  web.pages.set(`${TCG}/92/groups`, groups([[1, '2026-10-01T00:00:00']]));
  web.pages.set(`${TCG}/92/1/prices`, dollars([[70, 'Foil', 10.68, 3]]));
  expect((await runPrices(work, [])).message).toBe('1 Dollarpreis übernommen.');
  expect(readPricesInfo(work.db, 'pokemon')).toEqual({ day: '2026-12-29', file: null, notes: [] });
});

describe('TCGplayer, only for cards without a Cardmarket price', () => {
  beforeEach(() => {
    open({ cardmarket: { game: 6, alt: '-holo' }, tcgplayer: { categories: [3, 85], load: 'missing' } });
    web.pages.set(FILE, file(D29, ten(5)));
    web.pages.set(ECB_URL, ecb);
    web.pages.set('https://tcgcsv.com/last-updated.txt', '2026-12-28T20:05:28+0000');
    const old = '2026-10-01T00:00:00';
    web.pages.set(
      `${TCG}/3/groups`,
      groups([
        [1, old],
        [2, old],
      ]),
    );
    web.pages.set(
      `${TCG}/85/groups`,
      groups([
        [3, old],
        [4, old],
      ]),
    );
    for (const n of [1, 2, 3, 4]) {
      web.pages.set(`${TCG}/${n < 3 ? 3 : 85}/${n}/prices`, dollars([[n * 10, 'Normal', n, n]]));
    }
  });
  const asked = () => web.asked.filter((url) => url.startsWith(TCG)).map((url) => url.slice(TCG.length + 1));

  test('asks for nothing when no card needs it', async () => {
    await runPrices(work, []);
    expect(asked()).toEqual([]);
    expect(web.asked).toEqual([FILE]);
  });

  test('searches the group of a product once and then loads only that group', async () => {
    await runPrices(work, [30]);
    expect(asked()).toEqual(['3/groups', '85/groups', '3/1/prices', '3/2/prices', '85/3/prices']);
    expect(price(30, 'Normal', 'tcgplayer')).toMatchObject({ value: 281 });

    web.asked.length = 0;
    now = new Date('2026-12-30T03:30:30Z');
    web.pages.set('https://tcgcsv.com/last-updated.txt', '2026-12-29T20:05:28+0000');
    web.pages.set(`${TCG}/85/3/prices`, dollars([[30, 'Normal', 4, 4]]));
    await runPrices(work, [30]);
    expect(asked()).toEqual(['3/groups', '85/groups', '85/3/prices']);
    expect(price(30, 'Normal', 'tcgplayer')).toMatchObject({ value: 375, value_day: '2026-12-30' });

    // A second card continues the search where the first one ended.
    web.asked.length = 0;
    await runPrices(work, [30, 40]);
    expect(asked()).toEqual(['85/4/prices']);
  });

  test('looks for an unknown product again only in groups that have changed', async () => {
    await runPrices(work, [99]);
    expect(asked()).toHaveLength(6);
    web.asked.length = 0;
    now = new Date('2026-12-31T03:30:30Z');
    web.pages.set('https://tcgcsv.com/last-updated.txt', '2026-12-30T20:05:28+0000');
    web.pages.set(
      `${TCG}/3/groups`,
      groups([
        [1, '2026-10-01T00:00:00'],
        [2, '2026-12-30T12:00:00.5'],
      ]),
    );
    web.pages.set(`${TCG}/3/2/prices`, dollars([[99, 'Holofoil', 2, 2]]));
    await runPrices(work, [99]);
    expect(asked()).toEqual(['3/groups', '85/groups', '3/2/prices']);
    expect(price(99, 'Holofoil', 'tcgplayer')).toMatchObject({ value: 187 });
  });
});

test('a game without any price source is not an error', async () => {
  open({ cardmarket: null, tcgplayer: null });
  expect(await runPrices(work, [])).toEqual({ changed: false, message: 'Für dieses Spiel gibt es keine Preisquelle.' });
});

test('takes 80,000 products in a few seconds', async () => {
  open(EURO);
  const rows = (factor: number) =>
    Array.from({ length: 80_000 }, (_, i) =>
      row(i + 1, ((i % 900) + 1) * factor, { 'trend-holo': i % 2 ? 3 * factor : 0, 'avg7-holo': i % 2 ? 3 : null }),
    );
  web.pages.set(FILE, file(D28, rows(1)));
  await runPrices(work, []);
  web.pages.set(FILE, file(D29, rows(1.05)));
  const start = performance.now();
  await runPrices(work, []);
  expect(performance.now() - start).toBeLessThan(10_000);
  expect(work.db.prepare('SELECT count(*) FROM price').pluck().get()).toBe(120_000);
}, 60_000);
