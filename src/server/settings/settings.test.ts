import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { GUEST, OWNER, type TestContext, testContext, testServer } from '../testing.ts';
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
    version: '1.0.0-test',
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

test.each([
  [{ colour: 'red' }],
  [{ theme: 'pink' }],
  [{ theme: null }],
  [{ keepPhotos: 'yes' }],
  [{ defaultCondition: 'XX' }],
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
