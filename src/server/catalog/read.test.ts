import { afterEach, beforeEach, expect, test } from 'vitest';
import { OWNER, setPrice, type TestContext, TODAY, testContext } from '../testing.ts';
import { type PriceRow, priceOf, printIds, readSummaries } from './read.ts';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await testContext();
});
afterEach(() => ctx.close());

const read = (...keys: string[]) => {
  const ids = printIds(ctx.db, keys);
  return readSummaries(
    ctx.db,
    keys.flatMap((key) => ids.get(key) ?? []),
    OWNER.id,
    TODAY,
  );
};
const row = (change: Partial<PriceRow>): PriceRow => ({
  estimate: 0,
  cm_value: null,
  cm_day: null,
  cm_flags: null,
  tp_value: null,
  tp_day: null,
  tp_flags: null,
  ...change,
});

test('returns prints in the requested order with variants and prices', () => {
  const [zygarde, spinarak] = read('pokemon/german/perfect-order/120', 'pokemon/german/perfect-order/001');
  expect(zygarde).toMatchObject({
    name: 'Mega-Zygarde ex',
    lang: 'de',
    langs: ['de'],
    owned: 0,
    set: { name: 'Optimale Ordnung', nameAlt: 'Perfect Order', code: 'POR', total: 88 },
    variants: [{ key: 'holo', isDefault: true, price: { value: 25000, origin: 'cardmarket', day: TODAY, flags: [] } }],
  });
  expect(spinarak!.variants.map((v) => [v.label, v.price.value])).toEqual([
    ['Normal', 5],
    ['Reverse Holo', 20],
  ]);
});

test('follows renamed keys and ignores unknown ones', () => {
  expect(read('pokemon/german/perfect-order-old/012', 'pokemon/nothing').map((p) => p.name)).toEqual(['Silvarro ex']);
});

test('marks borrowed prices as estimates and dollar prices with their origin', () => {
  const [korean, iconic] = read('pokemon/korean/nullifying-zero/012', 'cyberpunk/MS01-WNC/retail/168');
  expect(korean!.variants[0]!.price).toEqual({ value: 300, origin: 'cardmarket', day: TODAY, flags: ['estimate'] });
  expect(iconic!.variants[0]!.price).toEqual({ value: 160000, origin: 'tcgplayer', day: TODAY, flags: [] });
  expect(iconic!.langs).toEqual(['en', 'fr']);
});

test('has no price rather than zero', () => {
  setPrice(ctx.paths, 'cardmarket', 1120, '', null, TODAY, 'offer');
  const [energy, zygarde] = read('pokemon/german/perfect-order/086', 'pokemon/german/perfect-order/120');
  expect(energy!.variants[0]!.price).toEqual({ value: null, origin: null, day: null, flags: [] });
  expect(zygarde!.variants[0]!.price).toEqual({ value: null, origin: null, day: null, flags: ['offer'] });
});

test('prefers a fresh dollar price over an old euro price, and the newest of old ones', () => {
  const both = { cm_value: 100, tp_value: 200, cm_flags: '', tp_flags: '' };
  expect(priceOf(row({ ...both, cm_day: '2026-12-26', tp_day: TODAY }), TODAY)).toMatchObject({
    value: 100,
    flags: [],
  });
  expect(priceOf(row({ ...both, cm_day: '2026-12-01', tp_day: TODAY }), TODAY)).toMatchObject({
    value: 200,
    flags: [],
  });
  expect(priceOf(row({ ...both, cm_day: '2026-12-01', tp_day: '2026-11-01' }), TODAY)).toMatchObject({
    value: 100,
    day: '2026-12-01',
    flags: ['old'],
  });
});
