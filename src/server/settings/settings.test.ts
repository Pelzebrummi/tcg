import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { dayNumber } from '#shared/days.ts';
import { valueHistory } from '../collection/history.ts';
import { addEntry, listCollection, removeEntries } from '../collection/service.ts';
import { GUEST, OWNER, type TestContext, TODAY, testContext, testServer } from '../testing.ts';
import { registerSettings } from './routes.ts';
import { defaultSettings, getSettings } from './service.ts';

let ctx: TestContext;
let app: FastifyInstance;
beforeEach(async () => {
  ctx = await testContext();
  app = testServer(ctx, [registerSettings]);
});
afterEach(async () => {
  await app.close();
  ctx.close();
});

const patch = (payload: unknown) =>
  app.inject({
    method: 'PATCH',
    url: '/api/settings',
    headers: { 'content-type': 'application/json' },
    payload: JSON.stringify(payload),
  });

test('bootstrap has everything the app needs to start', async () => {
  const answer = await app.inject('/api/bootstrap');
  expect(answer.statusCode).toBe(200);
  expect(answer.json()).toEqual({
    user: OWNER,
    settings: defaultSettings(),
    games: JSON.parse(JSON.stringify(ctx.games.map((game) => game.meta))),
  });
});

test('a change touches only what it names, and only the own settings', async () => {
  expect((await patch({ theme: 'dark', preferredLang: { pokemon: 'ja' } })).statusCode).toBe(200);
  const answer = await patch({ factors: { on: true, percent: { GD: 60 } } });
  const base = defaultSettings();
  const expected = {
    ...base,
    theme: 'dark',
    preferredLang: { ...base.preferredLang, pokemon: 'ja' },
    factors: { on: true, percent: { ...base.factors.percent, GD: 60 } },
  };
  expect(answer.json()).toEqual(expected);
  expect(getSettings(ctx.db, OWNER.id)).toEqual(expected);
  expect(getSettings(ctx.db, GUEST.id)).toEqual(base);
  expect((await patch({})).json()).toEqual(expected);
});

test('the value of today follows the deductions at once, also when they are switched off again', async () => {
  let requests = 0;
  const add = (condition: 'NM' | 'PO', userId = OWNER.id) =>
    addEntry(ctx, userId, { printKey: 'pokemon/german/perfect-order/012', condition, requestId: `s${++requests}` })
      .rows[0]!;
  add('PO');
  add('PO', GUEST.id);
  const recorded = (userId = OWNER.id) =>
    ctx.db
      .prepare(
        'SELECT sum(d.value * d.quantity) FROM entry_day d JOIN entry e ON e.id = d.entry_id WHERE d.day = ? AND e.user_id = ?',
      )
      .pluck()
      .get(dayNumber(TODAY), userId);
  const full = recorded() as number;
  expect(full).toBeGreaterThan(0);

  await patch({ factors: { on: true, percent: { PO: 80 } } });
  expect(recorded()).toBe(listCollection(ctx, OWNER.id)[0]!.price.value);
  expect(recorded()).toBeLessThan(full);
  expect(recorded(GUEST.id)).toBe(full);
  // Written with the deductions. Without them it must not stay like that.
  const second = add('NM');
  await patch({ factors: { on: false } });
  expect(recorded()).toBe(2 * full);
  removeEntries(ctx, OWNER.id, { ids: [second.id] });
  expect((await valueHistory(ctx, OWNER.id, { entryIds: null, from: null })).at(-1)!.value).toBe(full);
});

test('damaged products have a deduction of their own, which older settings do not know yet', async () => {
  const before = { factors: { on: true, percent: { MT: 100, NM: 100, EX: 90, GD: 60, LP: 50, PL: 35, PO: 20 } } };
  ctx.db.prepare('UPDATE main.user SET settings = ? WHERE id = ?').run(JSON.stringify(before), OWNER.id);
  expect(getSettings(ctx.db, OWNER.id).factors.percent).toMatchObject({ EX: 90, GD: 60, SEALED: 100, DAMAGED: 80 });
  const answer = await patch({ factors: { percent: { DAMAGED: 70 } } });
  expect(answer.json()).toMatchObject({ factors: { on: true, percent: { EX: 90, DAMAGED: 70 } } });
});

test.each([
  [{ colour: 'red' }],
  [{ theme: 'pink' }],
  [{ theme: null }],
  [{ keepPhotos: 'yes' }],
  [{ defaultCondition: 'XX' }],
  [{ defaultCondition: 'SEALED' }],
  [{ preferredLang: { pokemon: 'tlh' } }],
  [{ preferredLang: { chess: 'de' } }],
  [{ factors: { percent: { GD: 101 } } }],
  [{ factors: { percent: { GD: -1 } } }],
  [{ factors: { percent: { GD: 12.5 } } }],
  [{ factors: { percent: { XX: 50 } } }],
  [{ factors: { rounding: true } }],
  [{ theme: 'dark', colour: 'red' }],
  [[]],
  [null],
])('%j is refused and changes nothing', async (change) => {
  const answer = await patch(change);
  expect(answer.statusCode).toBe(400);
  expect(answer.json()).toHaveProperty('message');
  expect(getSettings(ctx.db, OWNER.id)).toEqual(defaultSettings());
});
