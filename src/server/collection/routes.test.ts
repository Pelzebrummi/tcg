import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { ChangeResult, Collection, HistoryPoint, ValueChange } from '#shared/api.ts';
import { openCatalogDb } from '../db/open.ts';
import { GUEST, OWNER, setPrice, type TestContext, TODAY, testContext, testServer } from '../testing.ts';
import { registerCollection } from './routes.ts';
import { addEntry } from './service.ts';
import { snapshotDay } from './snapshot.ts';

const DECIDUEYE = 'pokemon/german/perfect-order/012';

let ctx: TestContext;
let app: FastifyInstance;
let guest: FastifyInstance;
let now: Date;
beforeEach(async () => {
  now = new Date(`${TODAY}T12:00:00Z`);
  ctx = await testContext({ now: () => now });
  app = testServer(ctx, [registerCollection]);
  guest = testServer(ctx, [registerCollection], GUEST);
});
afterEach(async () => {
  await Promise.all([app.close(), guest.close()]);
  ctx.close();
});

let requests = 0;
const add = async (more: object = {}, server = app) => {
  const answer = await server.inject({
    method: 'POST',
    url: '/api/entries',
    payload: { printKey: DECIDUEYE, requestId: `h${++requests}`, ...more },
  });
  expect(answer.statusCode).toBe(200);
  return answer.json<ChangeResult>();
};
const collection = async (etag?: string, server = app) =>
  server.inject({ url: '/api/collection', headers: etag ? { 'if-none-match': etag } : {} });

test('add, edit, change many, remove, undo and history work over HTTP', async () => {
  const { rows } = await add({ quantity: 3 });
  const { id, updatedAt } = rows[0]!;
  const edited = await app.inject({
    method: 'PATCH',
    url: `/api/entries/${id}`,
    payload: { seen: updatedAt, quantity: 4 },
  });
  expect(edited.json<ChangeResult>().rows).toMatchObject([{ id, quantity: 4 }]);
  const stale = await app.inject({
    method: 'PATCH',
    url: `/api/entries/${id}`,
    payload: { seen: updatedAt, quantity: 1 },
  });
  expect([stale.statusCode, stale.json()]).toEqual([
    409,
    { code: 'conflict', message: expect.stringContaining('inzwischen') },
  ]);
  const many = await app.inject({
    method: 'PATCH',
    url: '/api/entries',
    payload: { ids: [id], patch: { location: 'Ordner' } },
  });
  expect(many.json<ChangeResult>().rows).toMatchObject([{ location: 'Ordner' }]);
  const removed = await app.inject({ method: 'POST', url: '/api/entries/remove', payload: { ids: [id] } });
  expect(removed.json<ChangeResult>()).toMatchObject({ rows: [], removed: [id] });
  const undo = { method: 'POST', url: `/api/changes/${removed.json<ChangeResult>().changeId}/undo` } as const;
  expect((await guest.inject(undo)).statusCode).toBe(404);
  expect((await app.inject(undo)).json<ChangeResult>().rows).toMatchObject([{ id, quantity: 4, location: 'Ordner' }]);
  // The app takes this answer for done.
  expect((await app.inject(undo)).json()).toMatchObject({ code: 'already-undone' });
  const history = await app.inject({ method: 'POST', url: '/api/history', payload: { entryIds: null, from: null } });
  expect(history.json<{ points: HistoryPoint[] }>()).toEqual({
    points: [{ day: TODAY, value: 1800, quantity: 4, withoutPrice: 0 }],
  });
  const change = await app.inject('/api/history/change?from=2026-12-01');
  expect(change.json<ValueChange>()).toEqual({ byPrices: 0, byPieces: 1800, byEdits: 0 });
  expect((await collection()).json<Collection>()).toMatchObject({ rows: [{ id, quantity: 4 }] });
});

test('a change whose answer got lost is only answered again', async () => {
  const { rows } = await add({ quantity: 3 });
  const { id, updatedAt } = rows[0]!;
  const count = ctx.db.prepare('SELECT count(*) FROM main.change').pluck();
  const { changeId } = await add({ location: 'Box' });
  let changes = count.get() as number;
  for (const [method, url, payload] of [
    ['PATCH', `/api/entries/${id}`, { seen: updatedAt, quantity: 4 }],
    ['PATCH', '/api/entries', { ids: [id], patch: { note: 'gut' } }],
    ['POST', '/api/entries/remove', { ids: [id] }],
    ['POST', `/api/changes/${changeId}/undo`, undefined],
  ] as const) {
    const send = (key: string, server = app) =>
      server.inject({ method, url, ...(payload && { payload }), headers: { 'idempotency-key': key } });
    const first = await send('einmal' + url);
    expect([url, first.statusCode, count.get()]).toEqual([url, 200, ++changes]);
    const again = await send('einmal' + url);
    expect([url, again.statusCode, count.get()]).toEqual([url, 200, changes]);
    expect(again.json()).toEqual(first.json());
    expect((await send('einmal' + url, guest)).statusCode).toBe(404);
  }
  const long = { method: 'POST', url: '/api/entries/remove', payload: { ids: [id] } } as const;
  expect((await app.inject({ ...long, headers: { 'idempotency-key': 'x'.repeat(101) } })).statusCode).toBe(400);
});

test('explains bad input in German', async () => {
  for (const [method, url, payload] of [
    ['POST', '/api/entries', { printKey: DECIDUEYE, requestId: 'x', quantity: 0 }],
    ['PATCH', '/api/entries/abc', { seen: '' }],
    ['PATCH', '/api/entries', { ids: 'all' }],
    ['POST', '/api/entries/remove', {}],
    ['POST', '/api/changes/abc/undo', {}],
    ['POST', '/api/history', { entryIds: null, from: 'gestern' }],
    ['POST', '/api/history', null],
    ['GET', '/api/history/change?from=gestern', undefined],
  ] as const) {
    const answer = await app.inject({ method, url, payload: payload ?? undefined });
    expect([url, answer.statusCode]).toEqual([url, 400]);
    expect(answer.json<{ message: string }>().message).toMatch(/^[A-ZÄÖÜ].*\.$/);
  }
});

test('answers 304 until anything on the list could differ', async () => {
  const { rows } = await add();
  let etag = '';
  const differs = async (what: string) => {
    const answer = await collection(etag);
    expect([what, answer.statusCode]).toEqual([what, 200]);
    etag = answer.headers.etag as string;
    const again = await collection(etag);
    expect([what, again.statusCode, again.body]).toEqual([what, 304, '']);
  };
  await differs('first');
  await add();
  await differs('added');
  ctx.db.prepare('UPDATE main.user SET settings = ? WHERE id = 1').run('{"factors":{"on":true}}');
  await differs('settings');
  setPrice(ctx.paths, 'cardmarket', 1012, '', 460);
  await differs('price');
  const cat = openCatalogDb(ctx.paths.catalogDb);
  cat.exec("UPDATE print SET name = 'Anders'");
  cat.close();
  await differs('catalogue');
  snapshotDay(ctx, TODAY);
  await differs('snapshot');
  now = new Date('2026-12-30T12:00:00Z');
  await differs('day');
  await app.inject({ method: 'POST', url: '/api/entries/remove', payload: { ids: [rows[0]!.id] } });
  await differs('removed');

  expect((await collection(`"other", ${etag}`)).statusCode).toBe(304);
  expect((await collection(etag.replace('W/', ''))).statusCode).toBe(304);
  expect((await collection(etag, guest)).statusCode).toBe(200);
  expect((await collection(etag)).headers['cache-control']).toBe('private, no-cache');

  // After a restart the counters start again, so an old tag must not fit by accident.
  const restarted = testServer(ctx, [registerCollection]);
  expect((await collection(etag, restarted)).statusCode).toBe(200);
  await restarted.close();
});

test('shows a photo only to its owner', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  for (const name of ['a1.jpg', 'gone.jpg', 'orphan.jpg'])
    if (name !== 'gone.jpg') writeFileSync(path.join(ctx.paths.photos, name), jpeg);
  addEntry(ctx, OWNER.id, { printKey: DECIDUEYE, requestId: 'p1' }, 'a1.jpg');
  addEntry(ctx, OWNER.id, { printKey: DECIDUEYE, requestId: 'p2', note: 'x' }, 'gone.jpg');
  // Even a name that belongs to an entry must not lead out of the folder.
  writeFileSync(path.join(ctx.config.dataDir, 'secret.jpg'), jpeg);
  addEntry(ctx, OWNER.id, { printKey: DECIDUEYE, requestId: 'p3', note: 'y' }, '../secret.jpg');
  expect((await app.inject('/api/photos/..%2Fsecret.jpg')).statusCode).toBe(404);
  const answer = await app.inject('/api/photos/a1.jpg');
  expect([answer.statusCode, answer.headers['content-type'], answer.rawPayload]).toEqual([200, 'image/jpeg', jpeg]);
  expect(answer.headers['cache-control']).toContain('private');
  expect((await guest.inject('/api/photos/a1.jpg')).statusCode).toBe(404);
  for (const name of ['gone.jpg', 'orphan.jpg', '..%2Fapp.db', '..%5Capp.db', 'a1.jpg%00', '.', 'a1.jpg:x', 'a1.svg'])
    expect([name, (await app.inject(`/api/photos/${name}`)).statusCode]).toEqual([name, 404]);
});

test('a running import does not hold up the collection', async () => {
  const importing = openCatalogDb(ctx.paths.catalogDb);
  importing.exec("BEGIN IMMEDIATE; UPDATE print SET name = 'unfertig'");
  try {
    const started = Date.now();
    const { rows } = await add();
    snapshotDay(ctx, TODAY);
    expect(rows[0]!.name).toBe('Silvarro ex');
    expect(Date.now() - started).toBeLessThan(5000);
  } finally {
    importing.exec('ROLLBACK');
    importing.close();
  }
});

test('waits for another process that writes to the collection', async () => {
  // A backup or a job may hold the lock for a moment. The change must neither fail nor get lost.
  const script = `
    const db = require('better-sqlite3')(process.argv[1]);
    db.exec("BEGIN IMMEDIATE; UPDATE user SET admin = admin");
    console.log('locked');
    setTimeout(() => { db.exec('COMMIT'); db.close(); }, 500);`;
  const other = spawn(process.execPath, ['-e', script, ctx.paths.appDb], { cwd: import.meta.dirname });
  const ended = new Promise((resolve) => other.once('exit', resolve));
  await new Promise((resolve) => other.stdout.once('data', resolve));
  expect((await add()).rows).toHaveLength(1);
  expect(await ended).toBe(0);
});
