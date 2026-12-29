import { readdirSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { ChangeResult } from '#shared/api.ts';
import { createApp } from '../app.ts';
import { hashToken } from '../auth/sessions.ts';
import { GUEST, NOW, OWNER } from '../testing.ts';
import { CARD, idOf, PHOTO, type ScanTest, scanTest } from './testing.ts';
import { tidy } from './tidy.ts';

const HOUR = 3_600_000;

let server: ScanTest;
beforeEach(async () => {
  server = await scanTest();
});
afterEach(() => server.close());

const age = (file: string, hours: number) => {
  const time = new Date(Date.now() - hours * HOUR);
  utimesSync(file, time, time);
};
const write = (dir: string, name: string, hours: number) => {
  writeFileSync(path.join(dir, name), 'x');
  age(path.join(dir, name), hours);
};
/** Everything counts as written a day ago. */
const ageAll = () => {
  const { scans, photos } = server.ctx.paths;
  for (const dir of [scans, photos]) for (const name of readdirSync(dir)) age(path.join(dir, name), 24);
};
const confirm = async (n: number, body: object = { printKey: CARD }) =>
  (await server.ask<ChangeResult>('POST', n, '/confirm', { body })).body;
const undo = async (id: number) =>
  (await server.app.inject({ method: 'POST', url: `/api/changes/${id}/undo` })).json<ChangeResult>();

test('files nobody needs go after an hour, open photos and files of others stay', async () => {
  const { scans, photos } = server.ctx.paths;
  await server.put(1);
  await server.ended(1);
  ageAll();
  write(scans, `${idOf(2)}.jpg`, 2);
  write(scans, `${idOf(3)}.jpg`, 0.9);
  write(scans, `${idOf(4)}.jpg.1a2b3c.part`, 2);
  write(scans, `${idOf(5)}.jpg.1a2b3c.part`, 0);
  write(photos, `${idOf(6)}.jpg`, 2);
  write(photos, `${idOf(7)}.jpg`, 0.9);
  write(photos, 'notiz.txt', 1000);
  tidy(server.ctx);
  expect(readdirSync(scans).sort()).toEqual([`${idOf(1)}.jpg`, `${idOf(3)}.jpg`, `${idOf(5)}.jpg.1a2b3c.part`]);
  expect(readdirSync(photos).sort()).toEqual([`${idOf(7)}.jpg`, 'notiz.txt']);
});

test('a photo stays as long as an entry has it or undo can bring it back', async () => {
  // Added to a line without a photo and taken back: only the log still knows the name.
  await server.app.inject({ method: 'POST', url: '/api/entries', payload: { printKey: CARD, requestId: 'a' } });
  await server.put(1);
  const added = await confirm(1);
  const undone = await undo(added.changeId);
  // Removed with its entry.
  await server.put(2);
  const { rows } = await confirm(2, { printKey: CARD, note: 'eigene Zeile' });
  const payload = { ids: [rows[0]!.id] };
  const removed = (
    await server.app.inject({ method: 'POST', url: '/api/entries/remove', payload })
  ).json<ChangeResult>();
  ageAll();
  tidy(server.ctx);
  expect((await undo(undone.changeId)).rows[0]!.photo).toBe(`${idOf(1)}.jpg`);
  expect((await undo(removed.changeId)).rows[0]!.photo).toBe(`${idOf(2)}.jpg`);
  expect([server.files(1).photos, server.files(2).photos]).toEqual([true, true]);
});

test('closed scans are forgotten after a week, open ones never', async () => {
  await server.put(1);
  await server.put(2);
  await confirm(1);
  const ids = () => server.ctx.db.prepare('SELECT id FROM main.scan').pluck().all();
  server.ctx.now = () => new Date(NOW.getTime() + 6 * 24 * HOUR);
  tidy(server.ctx);
  expect(ids()).toHaveLength(2);
  server.ctx.now = () => new Date(NOW.getTime() + 8 * 24 * HOUR);
  tidy(server.ctx);
  expect(ids()).toEqual([idOf(2)]);
});

test('the server tidies up when it starts', async () => {
  write(server.ctx.paths.scans, `${idOf(2)}.jpg`, 2);
  await server.app.ready();
  expect(readdirSync(server.ctx.paths.scans)).toEqual([]);
});

test('the photos of a deleted account go with it', async () => {
  await server.put(1, PHOTO, GUEST);
  await server.put(2, PHOTO, GUEST);
  await server.put(3);
  await server.ended(3);
  await server.ask('POST', 2, '/confirm', { user: GUEST, body: { printKey: CARD } });
  await confirm(3);
  ageAll();

  const { ctx } = server;
  const time = ctx.now().toISOString();
  ctx.db
    .prepare('INSERT INTO main.session VALUES (?, ?, ?, ?, ?)')
    .run(hashToken('anna'), OWNER.id, 'Test', time, time);
  const app = await createApp(ctx);
  const cookies = { kartei_session: 'anna' };
  const answer = await app.inject({ method: 'DELETE', url: `/api/users/${GUEST.id}`, cookies });
  await app.close();
  expect(answer.statusCode).toBe(204);
  expect([server.files(1).scans, server.files(2).photos, server.files(3).photos]).toEqual([false, false, true]);
});
