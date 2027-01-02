import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { EntryPatch, NewEntry, Settings } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { addDays, type Day, dayNumber } from '#shared/days.ts';
import { openCatalogDb } from '../db/open.ts';
import { GUEST, OWNER, setPrice, type TestContext, TODAY, testContext } from '../testing.ts';
import { undoChange } from './changes.ts';
import { valueHistory } from './history.ts';
import { addEntry, listCollection, patchEntry, removeEntries } from './service.ts';
import { snapshotDay } from './snapshot.ts';
import { valueChange } from './value-change.ts';

const DE = 'pokemon/german/perfect-order';
const SPINARAK = `${DE}/001`;
const DECIDUEYE = `${DE}/012`;
const ZYGARDE = `${DE}/120`;
const ENERGY = `${DE}/086`;
const BOX = 'pokemon/products/5001/de';

let ctx: TestContext;
let today: Day;
beforeEach(async () => {
  today = TODAY;
  ctx = await testContext({ now: () => new Date(`${today}T12:00:00Z`) });
});
afterEach(() => ctx.close());

let requests = 0;
const add = (input: Partial<NewEntry> = {}, user = OWNER.id): CollectionRow =>
  addEntry(ctx, user, { printKey: DECIDUEYE, requestId: `v${++requests}`, ...input }).rows[0]!;
const row = (id: number) => listCollection(ctx, OWNER.id).find((r) => r.id === id)!;
const patch = (id: number, change: Omit<EntryPatch, 'seen'>) =>
  patchEntry(ctx, OWNER.id, id, { ...change, seen: row(id).updatedAt });
const factors = (on: boolean, percent: Partial<Settings['factors']['percent']> = {}) =>
  ctx.db
    .prepare('UPDATE main.user SET settings = ? WHERE id = ?')
    .run(JSON.stringify({ factors: { on, percent } }), OWNER.id);
const days = (id: number) =>
  ctx.db.prepare('SELECT day, quantity, value FROM main.entry_day WHERE entry_id = ? ORDER BY day').raw().all(id);
/** The night's work of a day: new prices, then the snapshot. */
const night = (day: Day, prices: Record<number, number> = {}) => {
  today = day;
  for (const [product, value] of Object.entries(prices))
    setPrice(ctx.paths, 'cardmarket', Number(product), '', value, day);
  snapshotDay(ctx, day);
};
const published = (product: number, day: Day, value: number, sub = '') => {
  const cat = openCatalogDb(ctx.paths.catalogDb);
  cat.prepare("INSERT INTO price_day VALUES ('cardmarket', ?, ?, ?, ?)").run(product, sub, dayNumber(day), value);
  cat.close();
};
const forget = (sql: string) => {
  const cat = openCatalogDb(ctx.paths.catalogDb);
  cat.exec(sql);
  cat.close();
};
/** The source has another name for a print. */
const renamed = () =>
  forget(`UPDATE print SET key = 'pokemon/new' WHERE key = '${DECIDUEYE}';
    INSERT INTO moved VALUES ('${DECIDUEYE}', 'pokemon/new', 'pokemon')`);

describe('price', () => {
  test('the own price wins over the market and never gets a deduction', () => {
    factors(true, { PO: 20 });
    expect(add({ ownPrice: 999, condition: 'PO' }).price).toEqual({ value: 999, origin: 'own', day: TODAY, flags: [] });
  });

  test('the deduction applies only when switched on, not to graded cards, and never down to nothing', () => {
    const played = add({ condition: 'PL' });
    const graded = add({ condition: 'PL', grader: 'PSA', grade: '9' });
    const cheap = add({ printKey: SPINARAK, condition: 'PO' });
    const values = () => [played, graded, cheap].map(({ id }) => row(id).price.value);
    expect(values()).toEqual([450, 450, 5]);
    factors(true, { PL: 35, PO: 1 });
    expect(values()).toEqual([158, 450, 1]);
    expect(row(played.id).price).toMatchObject({ origin: 'cardmarket', day: TODAY, flags: [], full: 450 });
    expect(row(graded.id).price.full).toBeUndefined();
  });

  test('is missing, not zero, when nothing is known', () => {
    expect(add({ printKey: ENERGY }).price).toEqual({ value: null, origin: null, day: null, flags: [] });
    setPrice(ctx.paths, 'cardmarket', 1012, '', null, TODAY, 'offer');
    expect(add().price).toEqual({ value: null, origin: null, day: null, flags: ['offer'] });
  });

  test('keeps the last known value when the catalogue has none any more', () => {
    const { id } = add({ condition: 'EX' });
    night('2026-12-30', { 1012: 600 });
    forget('DELETE FROM price');
    night('2026-12-31');
    expect(row(id).price).toEqual({ value: 600, origin: 'cardmarket', day: '2026-12-30', flags: ['old'] });
    // The deduction still follows the settings.
    factors(true, { EX: 50 });
    expect(row(id).price).toMatchObject({ value: 300, flags: ['old'] });
  });

  test('also when its entry joins a newer one that has never had a price', () => {
    const { id } = add({ quantity: 3, location: 'Box 1' });
    forget('UPDATE variant SET cm_product = NULL WHERE cm_product = 1012');
    expect(add({ location: 'Box 2' }).price.value).toBeNull();
    expect(patch(id, { location: 'Box 2' }).rows).toMatchObject([
      { quantity: 4, price: { value: 450, flags: ['old'] } },
    ]);
  });

  test('never takes an own price or the price of another card for the last known value', () => {
    const own = add({ printKey: ENERGY, ownPrice: 5000 });
    const wrong = add({ printKey: ZYGARDE });
    night('2026-12-30');
    expect(patch(own.id, { ownPrice: null }).rows[0]!.price.value).toBeNull();
    // Joins the energy card.
    expect(patch(wrong.id, { printKey: ENERGY, note: 'war falsch' }).rows[0]!.price.value).toBeNull();
  });
});

describe('sealed products', () => {
  test('count their price, less with damage, and once opened only what the owner says', () => {
    const entries = [
      add({ printKey: BOX }),
      add({ printKey: BOX, condition: 'DAMAGED' }),
      add({ printKey: BOX, condition: 'OPENED' }),
      add({ printKey: BOX, condition: 'OPENED', ownPrice: 3000 }),
    ];
    const values = () => entries.map(({ id }) => row(id).price.value);
    expect(values()).toEqual([6000, 6000, null, 3000]);
    factors(true);
    expect(values()).toEqual([6000, 4800, null, 3000]);
    published(5001, addDays(TODAY, -40), 5000);
    expect(row(entries[0]!.id)).toMatchObject({ change7: 1000, change30: 1000 });
    expect(row(entries[2]!.id)).toMatchObject({
      price: { value: null, origin: null, day: null, flags: [] },
      change7: null,
      change30: null,
    });
  });

  test('opening one of three leaves the other two as they were', async () => {
    published(5001, addDays(TODAY, -8), 5000);
    const { id } = add({ printKey: BOX, quantity: 3 });
    night(addDays(TODAY, 1), { 5001: 6100 });
    const before = row(id);
    expect(before).toMatchObject({ price: { value: 6100 }, change7: 1100 });
    const { rows } = patch(id, { count: 1, condition: 'OPENED' });
    expect(rows).toMatchObject([
      { id, quantity: 2, condition: 'SEALED', price: before.price, change7: 1100 },
      { quantity: 1, condition: 'OPENED', price: { value: null, flags: [] }, change7: null },
    ]);
    expect(days(id)).toEqual([
      [dayNumber(TODAY), 3, 6000],
      [dayNumber(TODAY) + 1, 2, 6100],
    ]);
    // The market has done nothing to the opened one. Its owner has.
    expect(await valueChange(ctx, OWNER.id, TODAY)).toEqual({ byPrices: 200, byPieces: 0, byEdits: -6000 });
    expect((await valueHistory(ctx, OWNER.id, { entryIds: null, from: null })).at(-1)).toMatchObject({
      value: 12200,
      quantity: 3,
      withoutPrice: 1,
    });
  });

  test('one that was marked as opened by mistake is worth the same again, also when the price has gone since', () => {
    const { id } = add({ printKey: BOX });
    patch(id, { condition: 'OPENED' });
    night(addDays(TODAY, 1), { 5001: 6100 });
    forget('DELETE FROM price');
    expect(row(id).price.value).toBeNull();
    patch(id, { condition: 'SEALED' });
    expect(row(id).price).toMatchObject({ value: 6100, flags: ['old'] });
  });
});

test('what was stored before there were products is a card and worth the same', () => {
  const { id } = add({ quantity: 2 });
  const before = row(id);
  ctx.db.prepare("UPDATE main.entry SET facts = json_remove(facts, '$.product')").run();
  expect(row(id)).toEqual(before);
  forget('DELETE FROM card_set; DELETE FROM print; DELETE FROM variant');
  expect(row(id)).toMatchObject({ product: null, quantity: 2, price: { value: 450 } });
});

test('shows a print from its stored copy when the catalogue is gone', () => {
  const { id } = add({ printKey: SPINARAK, variantKey: 'reverse-holo' });
  const before = row(id);
  forget('DELETE FROM card_set; DELETE FROM print; DELETE FROM variant');
  expect(row(id)).toEqual({ ...before, price: { ...before.price, flags: ['old'] } });
  night('2026-12-30');
  expect(row(id)).toEqual({ ...before, price: { ...before.price, flags: ['old'] }, change7: null });
});

describe('snapshot', () => {
  test('writes one row per living entry of every user, however often it runs', () => {
    const mine = add({ quantity: 2 });
    const theirs = add({ quantity: 3, ownPrice: 7 }, GUEST.id);
    const energy = add({ printKey: ENERGY });
    const gone = add({ printKey: ZYGARDE });
    removeEntries(ctx, OWNER.id, { ids: [gone.id] });
    night('2026-12-30', { 1012: 500 });
    const all = ctx.db.prepare('SELECT * FROM main.entry_day').all();
    night('2026-12-30');
    expect(ctx.db.prepare('SELECT * FROM main.entry_day').all()).toEqual(all);
    const [yesterday, now] = [dayNumber(TODAY), dayNumber('2026-12-30')];
    expect(days(mine.id)).toEqual([
      [yesterday, 2, 450],
      [now, 2, 500],
    ]);
    expect(days(theirs.id)).toEqual([
      [yesterday, 3, 7],
      [now, 3, 7],
    ]);
    expect(days(energy.id).at(-1)).toEqual([now, 1, null]);
    expect(days(gone.id)).toEqual([]);
  });

  test('writes nothing for a day before the account existed, which can only come from a wrong clock', async () => {
    const { id } = add();
    today = '2019-01-01';
    snapshotDay(ctx, today);
    patch(id, { quantity: 2 });
    today = TODAY;
    expect(await valueHistory(ctx, OWNER.id, { entryIds: null, from: null })).toEqual([
      { day: TODAY, value: 900, quantity: 2, withoutPrice: 0 },
    ]);
  });

  test('refreshes the stored facts and renamed keys, but not updatedAt', () => {
    const { id, updatedAt } = add();
    renamed();
    forget("UPDATE print SET name = 'Neuer Name' WHERE key = 'pokemon/new'");
    night('2026-12-30');
    forget('DELETE FROM print');
    expect(row(id)).toMatchObject({ name: 'Neuer Name', printKey: 'pokemon/new', updatedAt });
  });

  test('every change is in today’s row at once', () => {
    const { id } = add({ quantity: 2 });
    patch(id, { quantity: 5 });
    expect(days(id)).toEqual([[dayNumber(TODAY), 5, 450]]);
    patch(id, { ownPrice: 1 });
    expect(days(id)).toEqual([[dayNumber(TODAY), 5, 1]]);
    removeEntries(ctx, OWNER.id, { ids: [id] });
    expect(days(id)).toEqual([]);
  });
});

describe('change of the value', () => {
  test('compares with 7 and 30 days ago', () => {
    const { id } = add();
    night(addDays(TODAY, 23), { 1012: 500 });
    night(addDays(TODAY, 30), { 1012: 800 });
    expect(row(id)).toMatchObject({ change7: 300, change30: 350 });
  });

  test('accepts a gap of three days, not more', () => {
    const { id } = add();
    night(addDays(TODAY, 10), { 1012: 500 });
    expect(row(id).change7).toBe(50);
    today = addDays(TODAY, 11);
    expect(row(id).change7).toBeNull();
  });

  test('uses the published history for a new entry, also of the second column', () => {
    published(1001, addDays(TODAY, -40), 90, 'alt');
    published(1001, addDays(TODAY, -8), 70, 'alt');
    published(1001, addDays(TODAY, -2), 30, 'alt');
    expect(add({ printKey: SPINARAK, variantKey: 'reverse-holo' })).toMatchObject({ change7: -50, change30: -70 });
    expect(add({ printKey: SPINARAK })).toMatchObject({ change7: null, change30: null });
  });

  test('starts with the first price anybody knows, as long as none is old enough', () => {
    factors(true, { EX: 50 });
    published(1012, TODAY, 450);
    const [mint, played] = [add(), add({ condition: 'EX' })];
    // Today's price has nothing to be compared with.
    expect(row(mint.id)).toMatchObject({ change7: null, change30: null });
    published(1012, addDays(TODAY, 1), 500);
    night(addDays(TODAY, 1), { 1012: 500 });
    expect(row(mint.id)).toMatchObject({ change7: 50, change30: 50 });
    expect(row(played.id)).toMatchObject({ change7: 25, change30: 25 });
    published(1012, addDays(TODAY, 9), 600);
    night(addDays(TODAY, 9), { 1012: 600 });
    expect(row(mint.id)).toMatchObject({ change7: 100, change30: 150 });
  });

  test('is unknown for own prices and without a price', () => {
    published(1012, addDays(TODAY, -40), 100);
    expect(add({ ownPrice: 100 })).toMatchObject({ change7: null, change30: null });
    expect(add({ printKey: ENERGY })).toMatchObject({ change7: null, change30: null });
  });

  test('a switched deduction does not look like a loss', () => {
    published(1012, TODAY, 400);
    const { id } = add({ condition: 'EX' });
    night(addDays(TODAY, 7), { 1012: 500 });
    expect(row(id).change7).toBe(50);
    factors(true, { EX: 50 });
    expect(row(id).change7).toBe(250 - 200);
    // Now recorded with the deduction; the older rows are still without it.
    night(addDays(TODAY, 7));
    expect(row(id).change7).toBe(250 - 200);
    night(addDays(TODAY, 14), { 1012: 600 });
    expect(row(id).change7).toBe(300 - 250);
  });

  test('a corrected card does not look like a loss', () => {
    const { id } = add({ printKey: ZYGARDE });
    night(addDays(TODAY, 7));
    expect(patch(id, { printKey: DECIDUEYE }).rows).toMatchObject([{ price: { value: 450 }, change7: null }]);
    night(addDays(TODAY, 14), { 1012: 460 });
    expect(row(id).change7).toBe(10);
  });

  test('a corrected product does not look like a loss', () => {
    forget('UPDATE variant SET cm_product = 1120 WHERE cm_product = 1012');
    const { id } = add();
    night(addDays(TODAY, 7));
    expect(row(id)).toMatchObject({ price: { value: 25000 }, change7: 0 });
    forget('UPDATE variant SET cm_product = 1012 WHERE cm_product = 1120');
    expect(row(id)).toMatchObject({ price: { value: 450 }, change7: null });
    published(1012, TODAY, 400);
    expect(row(id).change7).toBe(50);
  });

  test('neither does the first sale at Cardmarket after dollar prices', () => {
    forget("UPDATE variant SET tcg_product = 555, tcg_sub = 'Holofoil' WHERE cm_product = 1012");
    setPrice(ctx.paths, 'cardmarket', 1012, '', null);
    setPrice(ctx.paths, 'tcgplayer', 555, 'Holofoil', 2000);
    const { id } = add();
    night(addDays(TODAY, 7), { 1012: 1200 });
    expect(row(id)).toMatchObject({ price: { value: 1200, origin: 'cardmarket' }, change7: null });
    night(addDays(TODAY, 14), { 1012: 1300 });
    expect(row(id).change7).toBe(100);
  });

  test('days with only the last known value stay comparable', () => {
    const { id } = add();
    forget('DELETE FROM price');
    night(addDays(TODAY, 7));
    expect(row(id)).toMatchObject({ price: { value: 450, flags: ['old'] }, change7: 0 });
    night(addDays(TODAY, 14), { 1012: 500 });
    expect(row(id).change7).toBe(50);
  });
});

describe('history', () => {
  const history = (entryIds: number[] | null = null, from: Day | null = null, user = OWNER.id) =>
    valueHistory(ctx, user, { entryIds, from });

  test('adds up quantity and value per day and counts cards without a price', async () => {
    add({ quantity: 2 });
    add({ printKey: ENERGY, quantity: 3 });
    night('2026-12-30', { 1012: 500 });
    expect(await history()).toEqual([
      { day: TODAY, value: 900, quantity: 5, withoutPrice: 3 },
      { day: '2026-12-30', value: 1000, quantity: 5, withoutPrice: 3 },
    ]);
    expect(await history(null, '2026-12-30')).toHaveLength(1);
    expect(await history(null, '2027-01-01')).toEqual([]);
  });

  test('is empty without a collection', async () => {
    expect(await history()).toEqual([]);
  });

  test('keeps the days of removed entries and ends with the current state', async () => {
    const a = add();
    const b = add({ printKey: ZYGARDE });
    night('2026-12-30');
    removeEntries(ctx, OWNER.id, { ids: [b.id] });
    const total = [
      { day: TODAY, value: 25450, quantity: 2, withoutPrice: 0 },
      { day: '2026-12-30', value: 450, quantity: 1, withoutPrice: 0 },
    ];
    expect(await history()).toEqual(total);
    removeEntries(ctx, OWNER.id, { ids: [a.id] });
    expect(await history()).toEqual([total[0], { day: '2026-12-30', value: 0, quantity: 0, withoutPrice: 0 }]);
  });

  test('a change just after midnight does not hide the rest of the collection', async () => {
    add({ printKey: ZYGARDE });
    today = '2026-12-30';
    expect((await history()).at(-1)).toMatchObject({ day: today, value: 25000 });
    add();
    today = '2026-12-31';
    expect((await history()).map((p) => p.value)).toEqual([25000, 25450, 25450]);
  });

  test('covers only the given entries, and never those of others', async () => {
    const a = add();
    add({ printKey: ZYGARDE });
    const theirs = add({ printKey: ZYGARDE }, GUEST.id);
    night('2026-12-30');
    expect((await history([a.id, theirs.id])).map((p) => p.value)).toEqual([450, 450]);
    expect(await history([theirs.id])).toEqual([]);
    expect(await history([])).toEqual([]);
    expect((await history(null, null, GUEST.id)).map((p) => p.quantity)).toEqual([1, 1]);
  });

  test('past days are added up only once, and always give the same sums', async () => {
    const a = add({ quantity: 2 });
    const b = add({ printKey: ZYGARDE });
    night('2026-12-30');
    const whole = await history();
    night('2026-12-31', { 1012: 500 });
    removeEntries(ctx, OWNER.id, { ids: [a.id] });
    night('2027-01-02', { 1120: 26000 });
    expect((await history()).slice(0, 2)).toEqual(whole);
    expect(await history()).toEqual(await history([a.id, b.id]));
    expect(await history(null, '2026-12-31')).toEqual((await history()).slice(2));
    const sums = ctx.db.prepare('SELECT count(*) FROM main.user_day WHERE user_id = ?').pluck();
    expect(sums.get(OWNER.id)).toBe(3);
    expect(sums.get(GUEST.id)).toBe(0);
  });

  test('a night with a clock that was ahead leaves no trace', async () => {
    const curve = async () => (await history()).map(({ day, value }) => [day, value]);
    add();
    const sold = add({ printKey: ZYGARDE });
    night('2026-12-30');
    night('2027-02-28');
    // Whoever opens the app in the morning has everything up to then added up.
    today = '2027-03-01';
    await history();
    today = '2026-12-31';
    expect((await curve()).map(([day]) => day)).toEqual([TODAY, '2026-12-30', '2026-12-31']);
    night('2026-12-31');
    removeEntries(ctx, OWNER.id, { ids: [sold.id] });
    night('2027-01-01');
    const real = [
      [TODAY, 25450],
      ['2026-12-30', 25450],
      ['2026-12-31', 450],
      ['2027-01-01', 450],
    ];
    expect(await curve()).toEqual(real);
    // On the day it showed then, the card that was sold does not come back either.
    night('2027-02-28');
    today = '2027-03-01';
    expect(await curve()).toEqual([...real, ['2027-02-28', 450], ['2027-03-01', 450]]);
  });

  test('nor does a card that was added then', async () => {
    today = '2027-02-28';
    const { id } = add({ printKey: SPINARAK, variantKey: 'non-holo' });
    night('2026-12-30', { 1001: 20 });
    night('2027-01-06', { 1001: 40 });
    expect(row(id).change7).toBe(20);
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: 20, byPieces: 0, byEdits: 0 });
  });

  test('a day that was added up too early counts as it ended', async () => {
    add();
    today = '2026-12-31';
    await history();
    today = TODAY;
    add({ printKey: ZYGARDE });
    today = '2026-12-31';
    expect((await history()).map(({ value }) => value)).toEqual([25450, 25450]);
    expect(await valueChange(ctx, OWNER.id, TODAY)).toEqual({ byPrices: 0, byPieces: 0, byEdits: 0 });
  });

  test('a change is told apart into what prices did and what came or went', async () => {
    add({ quantity: 2 });
    const fewer = add({ printKey: SPINARAK, quantity: 3 });
    const sold = add({ printKey: ZYGARDE });
    const unknown = add({ printKey: ENERGY });
    add({ printKey: ZYGARDE }, GUEST.id);
    night('2026-12-30');
    night('2027-01-10', { 1012: 500, 1001: 10 });
    // Bought pieces join the entry that is there already.
    expect(add({ quantity: 10 }).quantity).toBe(12);
    add({ printKey: SPINARAK, condition: 'PL' });
    patch(fewer.id, { quantity: 1 });
    patch(unknown.id, { ownPrice: 300 });
    removeEntries(ctx, OWNER.id, { ids: [sold.id] });

    const change = await valueChange(ctx, OWNER.id, '2026-12-30');
    expect(change).toEqual({ byPrices: 2 * 50 + 5 + 300, byPieces: 10 * 500 + 10 - 2 * 5 - 25000, byEdits: 0 });
    const points = await history();
    expect(change.byPrices + change.byPieces).toBe(points.at(-1)!.value - points[1]!.value);
    // Between two recorded days the first one lasts. Before all of them there was nothing.
    expect(await valueChange(ctx, OWNER.id, '2027-01-05')).toEqual(change);
    const all = { byPrices: 0, byPieces: points.at(-1)!.value, byEdits: 0 };
    expect(await valueChange(ctx, OWNER.id, '2026-12-01')).toEqual(all);
  });

  test('what the owner corrects is not taken for prices', async () => {
    published(1012, TODAY, 450);
    published(1120, TODAY, 25000);
    const wrong = add({ quantity: 2 });
    const played = add({ printKey: ZYGARDE, condition: 'EX' });
    const graded = add({ printKey: ZYGARDE, grader: 'PSA', grade: '9' });
    night('2026-12-30');
    night('2027-01-10', { 1012: 500, 1120: 24000 });
    published(1012, '2027-01-10', 500);
    published(1120, '2027-01-10', 24000);
    const change = () => valueChange(ctx, OWNER.id, '2026-12-30');
    expect(await change()).toEqual({ byPrices: 2 * 50 - 2 * 1000, byPieces: 0, byEdits: 0 });

    // It was the other card all along, so its price counts and the difference between the two does not.
    patch(wrong.id, { printKey: ZYGARDE });
    let byEdits = 2 * (25000 - 450);
    expect(await change()).toEqual({ byPrices: -4 * 1000, byPieces: 0, byEdits });
    factors(true, { EX: 50 });
    // As the settings do.
    snapshotDay(ctx, today);
    byEdits -= 25000 / 2;
    expect(await change()).toEqual({ byPrices: -3 * 1000 - 500, byPieces: 0, byEdits });
    // Whoever sets a price of his own leaves the market.
    patch(graded.id, { ownPrice: 40000 });
    byEdits += 40000 - 25000;
    expect(await change()).toEqual({ byPrices: -2 * 1000 - 500, byPieces: 0, byEdits });

    // From the day after all that, a new price is a new price, also an own one.
    night('2027-01-11');
    expect(await valueChange(ctx, OWNER.id, '2027-01-11')).toEqual({ byPrices: 0, byPieces: 0, byEdits: 0 });
    night('2027-01-12', { 1120: 26000 });
    patch(graded.id, { ownPrice: 41000 });
    const byPrices = 2 * 2000 + 1000 + 1000;
    expect(await valueChange(ctx, OWNER.id, '2027-01-11')).toEqual({ byPrices, byPieces: 0, byEdits: 0 });
    patch(played.id, { location: 'Ordner' });
    expect(await valueChange(ctx, OWNER.id, '2027-01-11')).toEqual({ byPrices, byPieces: 0, byEdits: 0 });
  });

  test('pieces that only move to another entry neither come nor go', async () => {
    published(1120, TODAY, 25000);
    const pair = add({ printKey: ZYGARDE, quantity: 2, location: 'Box 1' });
    add({ quantity: 3, location: 'Box 1' });
    const other = add({ location: 'Box 2' });
    night('2026-12-30');
    night('2027-01-10', { 1012: 500, 1120: 24000 });
    const change = () => valueChange(ctx, OWNER.id, '2026-12-30');
    const byPrices = 4 * 50 - 2 * 1000;
    expect(await change()).toEqual({ byPrices, byPieces: 0, byEdits: 0 });

    // One of the two is put somewhere else, and two entries become one.
    const [one] = patch(pair.id, { location: 'Vitrine', count: 1 }).rows.filter(({ id }) => id !== pair.id);
    expect(patch(other.id, { location: 'Box 1' }).rows).toMatchObject([{ quantity: 4 }]);
    expect(await change()).toEqual({ byPrices, byPieces: 0, byEdits: 0 });
    // Only then it is found to be played. The other one is still as it was.
    factors(true, { EX: 50 });
    patch(one!.id, { condition: 'EX' });
    expect(await change()).toEqual({ byPrices: 4 * 50 - 1000 - 500, byPieces: 0, byEdits: -25000 / 2 });
    // Whoever sells one and buys another one has sold and bought, also when it is the same card.
    removeEntries(ctx, OWNER.id, { ids: [pair.id] });
    add({ printKey: ZYGARDE });
    expect(await change()).toEqual({ byPrices: 4 * 50 - 500, byPieces: -1000, byEdits: -25000 / 2 });
  });

  test('a piece that turns out to be another card is corrected, not exchanged', async () => {
    published(1120, TODAY, 25000);
    const { id } = add({ quantity: 3, condition: 'EX' });
    add({ printKey: ZYGARDE, location: 'Box' });
    night('2026-12-30');
    night('2027-01-10', { 1012: 500, 1120: 24000 });
    // It joins the entry this card already has.
    expect(patch(id, { printKey: ZYGARDE, condition: 'NM', location: 'Box', count: 1 }).rows).toMatchObject([
      { quantity: 2 },
      { quantity: 2 },
    ]);
    const change = () => valueChange(ctx, OWNER.id, '2026-12-30');
    const corrected = { byPrices: 2 * 50 - 2 * 1000, byPieces: 0, byEdits: 25000 - 450 };
    expect(await change()).toEqual(corrected);
    // What was moved before the first day has nothing to do with what comes and goes later.
    night('2027-01-11');
    removeEntries(ctx, OWNER.id, { ids: [id] });
    add({ printKey: ZYGARDE, location: 'Box', quantity: 2 });
    expect(await valueChange(ctx, OWNER.id, '2027-01-11')).toEqual({
      byPrices: 0,
      byPieces: 2 * 24000 - 2 * 500,
      byEdits: 0,
    });
  });

  test('two entries are only tied by the pieces that moved between them', async () => {
    published(1012, TODAY, 450);
    const rare = add({ printKey: ZYGARDE, quantity: 3 });
    const cheap = add();
    night('2026-12-30');
    const change = () => valueChange(ctx, OWNER.id, '2026-12-30');
    // A tap on the wrong card, taken back at once.
    undoChange(ctx, OWNER.id, patch(rare.id, { printKey: DECIDUEYE, count: 1 }).changeId);
    today = '2027-01-10';
    patch(rare.id, { quantity: 2 });
    patch(cheap.id, { quantity: 2 });
    expect(await change()).toEqual({ byPrices: 0, byPieces: 450 - 25000, byEdits: 0 });

    // One piece really is the other card. Another one is sold and another one bought.
    patch(rare.id, { printKey: DECIDUEYE, count: 1 });
    expect(await change()).toEqual({ byPrices: 0, byPieces: 450 - 25000, byEdits: 450 - 25000 });
    removeEntries(ctx, OWNER.id, { ids: [rare.id] });
    patch(cheap.id, { quantity: 4 });
    expect(await change()).toEqual({ byPrices: 0, byPieces: 2 * (450 - 25000), byEdits: 450 - 25000 });
  });

  test('a piece that moves twice is still one piece', async () => {
    const pair = add({ printKey: ZYGARDE, quantity: 2 });
    const album = add({ printKey: ZYGARDE, location: 'Ordner' });
    night('2026-12-30');
    night('2027-01-10', { 1120: 26000 });
    const [box] = patch(pair.id, { location: 'Box', count: 1 }).rows.filter(({ id }) => id !== pair.id);
    expect(patch(box!.id, { location: 'Ordner' }).rows).toMatchObject([{ id: album.id, quantity: 2 }]);
    // The other one is sold, and one more is bought.
    removeEntries(ctx, OWNER.id, { ids: [pair.id] });
    patch(album.id, { quantity: 3 });
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: 2 * 1000, byPieces: 1000, byEdits: 0 });
  });

  test('old pieces that join newer ones are still the old ones', async () => {
    const old = add({ quantity: 3, location: 'Box 1' });
    night('2026-12-30');
    today = '2026-12-31';
    // Two are scanned as this card, and one of them is really another one.
    const scanned = add({ quantity: 2 });
    patch(scanned.id, { printKey: ZYGARDE, count: 1 });
    const bought = { byPrices: 0, byPieces: 450 + 25000, byEdits: 0 };
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual(bought);
    today = '2027-01-01';
    expect(patch(old.id, { location: null }).rows).toMatchObject([{ id: scanned.id, quantity: 4 }]);
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual(bought);
  });

  test('what came last is corrected first', async () => {
    const { id } = add({ quantity: 4 });
    night('2026-12-30');
    today = '2026-12-31';
    patch(id, { quantity: 2 });
    expect(add({ quantity: 4 })).toMatchObject({ id, quantity: 6 });
    patch(id, { printKey: ZYGARDE, count: 4 });
    const byPieces = 4 * 25000 - 2 * 450;
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: 0, byPieces, byEdits: 0 });
  });

  test('a quantity that was only a slip leaves no trace', async () => {
    const { id } = add({ quantity: 3 });
    night('2026-12-30');
    night('2027-01-10', { 1012: 500 });
    const change = () => valueChange(ctx, OWNER.id, '2026-12-30');
    patch(id, { quantity: 1 });
    patch(id, { quantity: 3 });
    expect(await change()).toEqual({ byPrices: 3 * 50, byPieces: 0, byEdits: 0 });
    // One more than there were is a new one.
    patch(id, { quantity: 2 });
    patch(id, { quantity: 4 });
    expect(await change()).toEqual({ byPrices: 3 * 50, byPieces: 500, byEdits: 0 });
    // So is a card that is added after a sale, and whatever comes on another day.
    patch(id, { quantity: 2 });
    add();
    expect(await change()).toEqual({ byPrices: 2 * 50, byPieces: 500 - 450, byEdits: 0 });
    today = '2027-01-11';
    patch(id, { quantity: 4 });
    expect(await change()).toEqual({ byPrices: 2 * 50, byPieces: 2 * 500 - 450, byEdits: 0 });
  });

  test('what is sold while two entries become one is what came last, too', async () => {
    const { id } = add({ quantity: 2 });
    add({ location: 'Box' });
    night('2026-12-30');
    night('2027-01-10', { 1012: 500 });
    expect(add().quantity).toBe(3);
    const change = () => valueChange(ctx, OWNER.id, '2026-12-30');
    const joined = { byPrices: 3 * 50, byPieces: 0, byEdits: 0 };
    const { changeId, rows } = patch(id, { quantity: 2, location: 'Box' });
    expect(rows).toMatchObject([{ quantity: 3 }]);
    expect(await change()).toEqual(joined);
    // The same ones go back, and once more.
    const undone = undoChange(ctx, OWNER.id, changeId);
    expect(await change()).toEqual({ ...joined, byPieces: 500 });
    undoChange(ctx, OWNER.id, undone.changeId);
    expect(await change()).toEqual(joined);
  });

  test('a sale with a clock that was ahead does not count again later', async () => {
    const { id } = add({ quantity: 2 });
    night('2026-12-30');
    today = '2027-02-28';
    patch(id, { quantity: 1 });
    night('2026-12-31');
    night('2027-01-11');
    night('2027-01-12', { 1012: 500 });
    expect(await valueChange(ctx, OWNER.id, '2027-01-11')).toEqual({ byPrices: 50, byPieces: 0, byEdits: 0 });
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: 50, byPieces: -450, byEdits: 0 });
  });

  test('taking back a sale brings back the same pieces', async () => {
    const pair = add({ quantity: 2, location: 'Box 1' });
    const other = add({ location: 'Box 2' });
    night('2026-12-30');
    night('2027-01-10', { 1012: 500 });
    const kept = { byPrices: 3 * 50, byPieces: 0, byEdits: 0 };
    const sold = removeEntries(ctx, OWNER.id, { ids: [pair.id, other.id] });
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: 0, byPieces: -3 * 450, byEdits: 0 });
    today = '2027-01-11';
    const back = undoChange(ctx, OWNER.id, sold.changeId);
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual(kept);
    // Sold after all, and then once more not.
    undoChange(ctx, OWNER.id, undoChange(ctx, OWNER.id, back.changeId).changeId);
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual(kept);
    // Whoever puts them all together and sells one has sold one.
    patch(pair.id, { location: 'Box 2', quantity: 1 });
    const byPieces = -450;
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: 2 * 50, byPieces, byEdits: 0 });
  });

  test('also when a card was added and taken back in between', async () => {
    const { id } = add({ quantity: 3 });
    night('2026-12-30');
    night('2027-01-10', { 1012: 500 });
    const sold = patch(id, { quantity: 1 });
    const wrong = addEntry(ctx, OWNER.id, { printKey: DECIDUEYE, requestId: 'wrong' });
    undoChange(ctx, OWNER.id, wrong.changeId);
    undoChange(ctx, OWNER.id, sold.changeId);
    expect(row(id).quantity).toBe(3);
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: 3 * 50, byPieces: 0, byEdits: 0 });
  });

  test('pieces that move back on a later day neither come nor go', async () => {
    const [one, two] = ['Box 1', 'Box 2'].map((location) => add({ printKey: ZYGARDE, location }));
    const pair = add({ quantity: 2 });
    night('2026-12-30');
    const joined = patch(two!.id, { location: 'Box 1' });
    const split = patch(pair.id, { location: 'Vitrine', count: 1 });
    today = '2026-12-31';
    const parted = undoChange(ctx, OWNER.id, joined.changeId);
    undoChange(ctx, OWNER.id, split.changeId);
    expect([row(one!.id), row(two!.id), row(pair.id)].map(({ quantity }) => quantity)).toEqual([1, 1, 2]);
    night('2027-01-10', { 1012: 500, 1120: 26000 });
    const byPrices = 2 * 1000 + 2 * 50;
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices, byPieces: 0, byEdits: 0 });
    // And once more, by taking back that they were taken back.
    undoChange(ctx, OWNER.id, parted.changeId);
    expect(row(one!.id).quantity).toBe(2);
    for (const from of [TODAY, '2026-12-30', '2026-12-31'])
      expect(await valueChange(ctx, OWNER.id, from)).toEqual({ byPrices, byPieces: 0, byEdits: 0 });
  });

  test('what is changed and changed back leaves no trace', async () => {
    const { id } = add({ condition: 'EX', quantity: 2 });
    // The published history has only noticeable changes, so it is not exactly what was recorded.
    published(1012, TODAY, 447);
    night('2026-12-30');
    night('2027-01-06', { 1012: 500 });
    const change = () => valueChange(ctx, OWNER.id, '2026-12-30');
    const prices = { byPrices: 2 * 50, byPieces: 0, byEdits: 0 };
    const switched = (on: boolean) => {
      factors(on, { EX: 50 });
      snapshotDay(ctx, today);
    };
    switched(true);
    expect(await change()).toMatchObject({ byEdits: 2 * (224 - 450) });
    patch(id, { ownPrice: 300 });
    switched(false);
    patch(id, { ownPrice: null });
    expect(await change()).toEqual(prices);
    expect(row(id).change7).toBe(50);

    // Also after some days.
    switched(true);
    night('2027-01-08');
    switched(false);
    expect(await change()).toEqual(prices);
  });

  test('nor does it for a card whose earlier price was never published', async () => {
    const { id } = add({ condition: 'EX', quantity: 2 });
    night('2026-12-30');
    night('2027-01-06', { 1012: 500 });
    const prices = { byPrices: 2 * 50, byPieces: 0, byEdits: 0 };
    const switched = (on: boolean) => {
      factors(on, { EX: 50 });
      snapshotDay(ctx, today);
    };
    for (const day of ['2027-01-06', '2027-01-08']) {
      night(day);
      switched(true);
      night(addDays(day, 1));
      switched(false);
      expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual(prices);
    }
    // Also when it was a mistake that is taken back on a later day.
    const { changeId } = patch(id, { ownPrice: 100 });
    night('2027-01-10');
    undoChange(ctx, OWNER.id, changeId);
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual(prices);
    expect(await valueChange(ctx, OWNER.id, '2027-01-09')).toEqual({ byPrices: 0, byPieces: 0, byEdits: 800 });
  });

  test('nor does a wrong card or variant that is set right again', async () => {
    const { id } = add({ printKey: SPINARAK, variantKey: 'non-holo', quantity: 100 });
    night('2026-12-30', { 1001: 20 });
    night('2027-01-06', { 1001: 40 });
    const prices = { byPrices: 100 * 20, byPieces: 0, byEdits: 0 };
    undoChange(ctx, OWNER.id, patch(id, { printKey: ZYGARDE }).changeId);
    expect(row(id).change7).toBe(20);
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual(prices);
    // By hand, and only on the next day.
    patch(id, { variantKey: 'reverse-holo' });
    night('2027-01-07');
    patch(id, { variantKey: 'non-holo' });
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual(prices);
  });

  test('an own price is the same whatever card it is for', async () => {
    const { id } = add({ ownPrice: 1000 });
    night('2026-12-30');
    today = '2027-01-06';
    patch(id, { ownPrice: 800 });
    patch(id, { printKey: ZYGARDE });
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: -200, byPieces: 0, byEdits: 0 });
  });

  test('a print the source has renamed is still the same card', async () => {
    const { id } = add({ quantity: 2 });
    night('2026-12-30');
    renamed();
    night('2027-01-06', { 1012: 500 });
    expect(row(id)).toMatchObject({ printKey: 'pokemon/new', change7: 50 });
    const prices = { byPrices: 2 * 50, byPieces: 0, byEdits: 0 };
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual(prices);
  });

  test('also when its pieces had joined another entry before', async () => {
    const other = add({ quantity: 4, location: 'Box 2' });
    add({ quantity: 6, location: 'Box 1' });
    night('2026-12-30');
    today = '2026-12-31';
    patch(other.id, { location: 'Box 1' });
    renamed();
    night('2027-01-06', { 1012: 500 });
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: 10 * 50, byPieces: 0, byEdits: 0 });
  });

  test('also when it was taken for another card meanwhile', async () => {
    const { id } = add({ quantity: 2 });
    night('2026-12-30');
    today = '2026-12-31';
    patch(id, { printKey: ZYGARDE });
    renamed();
    night('2027-01-06', { 1012: 500 });
    patch(id, { printKey: 'pokemon/new' });
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: 2 * 50, byPieces: 0, byEdits: 0 });
  });

  test('a price that comes from another source is still a price', async () => {
    forget("UPDATE variant SET tcg_product = 555, tcg_sub = 'Holofoil' WHERE cm_product = 1012");
    setPrice(ctx.paths, 'cardmarket', 1012, '', null);
    setPrice(ctx.paths, 'tcgplayer', 555, 'Holofoil', 2000);
    add();
    night('2026-12-30');
    night('2027-01-10', { 1012: 1200 });
    expect(await valueChange(ctx, OWNER.id, '2026-12-30')).toEqual({ byPrices: -800, byPieces: 0, byEdits: 0 });
  });

  test('many entries are read in parts, so other requests get their turn', async () => {
    const ids = Array.from({ length: 450 }, (_, n) => add({ location: `Fach ${n}` }).id);
    night('2026-12-30');
    let turns = 0;
    const others = setInterval(() => turns++, 0);
    expect(await history(ids)).toMatchObject([
      { day: TODAY, quantity: 450, value: 450 * 450 },
      { day: '2026-12-30', quantity: 450 },
    ]);
    clearInterval(others);
    expect(turns).toBeGreaterThan(0);
  });
});
