import { afterEach, beforeEach, expect, test } from 'vitest';
import { importCatalog } from '../db/catalog-writer.ts';
import { openCatalogDb } from '../db/open.ts';
import { OWNER, type TestContext, testContext } from '../testing.ts';
import { undoChange } from './changes.ts';
import { valueHistory } from './history.ts';
import { addEntry, listCollection, patchEntries } from './service.ts';
import { snapshotDay } from './snapshot.ts';

const COUNT = 10_000;
const SET = 'pokemon/english/big';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await testContext();
  const cat = openCatalogDb(ctx.paths.catalogDb);
  await importCatalog(cat, 'pokemon', 1, async (out) => {
    out.set({ key: SET, lang: 'en', name: 'Big Set', released: '2026-01-01' });
    for (let i = 0; i < COUNT; i++)
      out.print({
        key: `${SET}/${i}`,
        setKey: SET,
        langs: ['en'],
        name: `Card ${i}`,
        number: `${i}`,
        image: `i${i}`,
        attrs: { types: ['Grass'], hp: 60, stage: 'Basis', species: ['Webarak'] },
        variants: [{ key: 'holo', label: 'Holo', price: { cardmarket: { product: 100_000 + i, alt: false } } }],
      });
  });
  const price = cat.prepare(
    `INSERT INTO price (source, product, sub, day, value, value_day) VALUES ('cardmarket', ?, '', '2026-12-29', ?, '2026-12-29')`,
  );
  const history = cat.prepare("INSERT INTO price_day VALUES ('cardmarket', ?, '', ?, ?)");
  cat.transaction(() => {
    for (let i = 0; i < COUNT; i++) {
      price.run(100_000 + i, 100 + i);
      for (let day = 20_700; day < 20_800; day += 10) history.run(100_000 + i, day, 50 + i);
    }
  })();
  cat.close();

  addEntry(ctx, OWNER.id, { printKey: `${SET}/0`, requestId: 'first' });
  ctx.db
    .prepare(
      `INSERT INTO main.entry (user_id, game, print_key, variant_key, lang, condition, quantity, facts, added_at, updated_at)
       SELECT user_id, game, '${SET}/' || n.value, variant_key, lang, condition, 1, facts, added_at, updated_at
       FROM main.entry, json_each(?) n`,
    )
    .run(JSON.stringify(Array.from({ length: COUNT - 1 }, (_, i) => i + 1)));
}, 60_000);
afterEach(() => ctx.close());

const timed = <T>(name: string, work: () => T): [T, number] => {
  const start = performance.now();
  const result = work();
  const ms = performance.now() - start;
  if (process.env.KARTEI_TIMES) process.stdout.write(`${name}: ${Math.round(ms)} ms\n`);
  return [result, ms];
};

// The limits are several times what was measured, so a busy machine does not fail the test.
test('10,000 entries stay fast', async () => {
  const [rows, first] = timed('list without own history', () => listCollection(ctx, OWNER.id));
  expect(rows).toHaveLength(COUNT);
  expect(rows[7]).toMatchObject({ name: 'Card 7', price: { value: 107 }, change7: 50 });
  expect(first).toBeLessThan(2000);

  const [, snapshot] = timed('first snapshot', () => snapshotDay(ctx, '2026-12-29'));
  expect(snapshot).toBeLessThan(3000);
  timed('second snapshot', () => snapshotDay(ctx, '2026-12-29'));
  ctx.db.exec(`INSERT INTO main.entry_day SELECT entry_id, day - n.value, quantity, d.value FROM main.entry_day d,
    json_each('[1,2,3,4,5,6,7,8,9,10,28,29,30,31,32,33]') n`);
  const [, list] = timed('list', () => listCollection(ctx, OWNER.id));
  expect(list).toBeLessThan(2000);

  timed('add one', () => addEntry(ctx, OWNER.id, { printKey: `${SET}/5`, requestId: 'one' }));
  await valueHistory(ctx, OWNER.id, { entryIds: null, from: null });
  const start = performance.now();
  expect(await valueHistory(ctx, OWNER.id, { entryIds: null, from: null })).toHaveLength(17);
  expect(performance.now() - start).toBeLessThan(1000);
  const ids = rows.slice(0, 5000).map((row) => row.id);
  const [change, bulk] = timed('change 5000', () => patchEntries(ctx, OWNER.id, { ids, patch: { location: 'X' } }));
  expect(change.rows).toHaveLength(5000);
  expect(bulk).toBeLessThan(6000);
  const [, undo] = timed('undo 5000', () => undoChange(ctx, OWNER.id, change.changeId));
  expect(undo).toBeLessThan(6000);
}, 60_000);
