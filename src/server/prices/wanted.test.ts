import { afterEach, beforeEach, expect, test } from 'vitest';
import { writePricesInfo } from '../jobs/info.ts';
import { NOW, OWNER, setPrice, type TestContext, TODAY, testContext } from '../testing.ts';
import { wantedProducts } from './wanted.ts';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await testContext();
});
afterEach(() => ctx.close());

const own = (game: string, printKey: string, variantKey: string, removedAt: string | null = null) =>
  ctx.db
    .prepare(
      `INSERT INTO entry (user_id, game, print_key, variant_key, lang, condition, quantity, facts, added_at, updated_at,
         removed_at)
       VALUES (?, ?, ?, ?, 'en', 'NM', 1, '{}', ?, ?, ?)`,
    )
    .run(OWNER.id, game, printKey, variantKey, NOW.toISOString(), NOW.toISOString(), removedAt);
const wanted = (game: string) => wantedProducts(ctx.db, game, TODAY);
/** Gives the Silvarro cards a TCGplayer product as well. */
const link = () =>
  ctx.db.prepare(`UPDATE cat.variant SET tcg_product = 555, tcg_sub = 'Holofoil' WHERE cm_product = 1012`).run();

test('lists owned cards that only TCGplayer can price', () => {
  expect(wanted('cyberpunk')).toEqual([]);
  own('cyberpunk', 'cyberpunk/MS01-WNC/retail/168', 'foil');
  own('cyberpunk', 'cyberpunk/MS01-WNC/retail/011', 'foil');
  expect(wanted('cyberpunk')).toEqual([715168]);
  expect(wanted('pokemon')).toEqual([]);
});

test('ignores removed cards', () => {
  own('cyberpunk', 'cyberpunk/MS01-WNC/retail/168', 'foil', NOW.toISOString());
  expect(wanted('cyberpunk')).toEqual([]);
});

test('leaves out what Cardmarket prices, unless that price is outdated; follows renamed cards', () => {
  link();
  own('pokemon', 'pokemon/german/perfect-order-old/012', 'holo');
  expect(wanted('pokemon')).toEqual([]);
  setPrice(ctx.paths, 'cardmarket', 1012, '', 450, '2026-12-20');
  expect(wanted('pokemon')).toEqual([555]);
  setPrice(ctx.paths, 'cardmarket', 1012, '', null);
  expect(wanted('pokemon')).toEqual([555]);
});

test('an outage of Cardmarket does not make every price outdated', () => {
  link();
  own('pokemon', 'pokemon/german/perfect-order/012', 'holo');
  setPrice(ctx.paths, 'cardmarket', 1012, '', 450, '2026-12-20');
  // With the file of the next day the value is three days old, and with the one after that it is too old.
  writePricesInfo(ctx.db, 'pokemon', { day: '2026-12-22', file: null, notes: [] });
  expect(wanted('pokemon')).toEqual([]);
  writePricesInfo(ctx.db, 'pokemon', { day: '2026-12-23', file: null, notes: [] });
  expect(wanted('pokemon')).toEqual([555]);
});
