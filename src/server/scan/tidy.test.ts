import { readdirSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { ChangeResult } from '#shared/api.ts';
import { createApp } from '../app.ts';
import { hashToken } from '../auth/sessions.ts';
import { GUEST, NOW, OWNER, testContext } from '../testing.ts';
import { CARD, idOf, PHOTO, type ScanTest, scanTest } from './testing.ts';
import { tidy } from './tidy.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let server: ScanTest;
beforeEach(async () => {
  server = await scanTest();
});
afterEach(() => server.close());

const write = (dir: string, name: string, hours: number) => {
  const file = path.join(dir, name);
  const time = new Date(Date.now() - hours * HOUR);
  writeFileSync(file, 'x');
  utimesSync(file, time, time);
};
const after = (days: number) => new Date(NOW.getTime() + days * DAY);
/** The daily tasks have run at a time. */
const worked = (time: Date) =>
  server.ctx.db
    .prepare(`INSERT OR REPLACE INTO main.job (id, state, finished_at) VALUES ('backup', 'done', ?)`)
    .run(time.toISOString());
/** Tidies up so many days after today, on a server that has been running since. */
const tidyIn = (days: number) => {
  worked(after(days - 1));
  tidy({ ...server.ctx, now: () => after(days) });
};
/** What lies in the folders of the photos, without the ending. */
const folders = () => {
  const { scans, photos, oldPhotos } = server.ctx.paths;
  const list = (dir: string) => readdirSync(dir).map((name) => name.replace(/^0+(\d)\.jpg/, '$1'));
  return { scans: list(scans), photos: list(photos), old: list(oldPhotos) };
};
const confirm = async (n: number, body: object = { printKey: CARD }) =>
  (await server.ask<ChangeResult>('POST', n, '/confirm', { body })).body;
const undo = async (id: number) =>
  (await server.app.inject({ method: 'POST', url: `/api/changes/${id}/undo` })).json<ChangeResult>();

test('a photo nobody mentions goes 30 days after it was found, a part after an hour, files of others stay', async () => {
  const { scans, photos } = server.ctx.paths;
  await server.put(1);
  write(scans, `${idOf(2)}.jpg`, 5000);
  write(scans, `${idOf(3)}.jpg.1a2b3c.part`, 2);
  write(scans, `${idOf(4)}.jpg.1a2b3c.part`, 0);
  write(photos, `${idOf(5)}.jpg`, 5000);
  write(photos, 'notiz.txt', 5000);
  tidyIn(0);
  const kept = { scans: ['1', '4.1a2b3c.part'], photos: ['notiz.txt'] };
  expect(folders()).toEqual({ ...kept, old: ['2', '5'] });
  tidyIn(29);
  expect(folders().old).toEqual(['2', '5']);
  tidyIn(31);
  expect(folders()).toEqual({ ...kept, old: [] });
});

test('a wrong clock does not cost a photo that waits for another database', () => {
  const at = (time: Date) => tidy({ ...server.ctx, now: () => time });
  write(server.ctx.paths.photos, `${idOf(1)}.jpg`, 0);
  // After a power cut a server may begin in the year 2015 until the network has told it the time.
  worked(after(0));
  at(new Date('2015-01-01T00:00:10Z'));
  expect(folders().old).toEqual(['1']);
  tidyIn(1);
  expect(folders().old).toEqual(['1']);
  // One start with a clock far ahead. The day after shows whether it was right.
  at(after(400));
  expect(folders().old).toEqual(['1']);
  tidyIn(2);
  expect(folders().old).toEqual(['1']);
  // The server was off for so long. Then the photo goes a day later.
  at(after(60));
  expect(folders().old).toEqual(['1']);
  tidyIn(61);
  expect(folders().old).toEqual([]);
});

test('another database does not cost a photo: what is missing comes back', async () => {
  for (const n of [1, 2, 3]) await server.put(n);
  // Added 1 and removed 2 again, only undo still knows its photo. 3 is not confirmed yet.
  await confirm(1);
  const { rows } = await confirm(2, { printKey: CARD, note: 'eigene Zeile' });
  await server.app.inject({ method: 'POST', url: '/api/entries/remove', payload: { ids: [rows[0]!.id] } });
  // The backup is from the time when 1 was waiting.
  const backup = await testContext();
  backup.db
    .prepare(`INSERT INTO main.scan (id, user_id, state, created_at) VALUES (?, ?, 'waiting', ?)`)
    .run(idOf(1), OWNER.id, NOW.toISOString());
  tidyIn(8);
  expect(folders()).toEqual({ scans: ['3'], photos: ['1', '2'], old: [] });

  tidy({ ...server.ctx, db: backup.db });
  expect(folders()).toEqual({ scans: ['1'], photos: [], old: ['1', '2', '3'] });
  tidy(server.ctx);
  expect(folders()).toMatchObject({ scans: ['3'], photos: ['1', '2'] });
  backup.close();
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
  tidy(server.ctx);
  expect((await undo(undone.changeId)).rows[0]!.photo).toBe(`${idOf(1)}.jpg`);
  expect((await undo(removed.changeId)).rows[0]!.photo).toBe(`${idOf(2)}.jpg`);
  expect([server.files(1).photos, server.files(2).photos]).toEqual([true, true]);
});

test('closed scans are forgotten after a week and their files with them, open ones never', async () => {
  await server.put(1);
  await server.put(2);
  await confirm(1);
  const ids = () => server.ctx.db.prepare('SELECT id FROM main.scan').pluck().all();
  tidyIn(6);
  expect(ids()).toHaveLength(2);
  expect(folders()).toEqual({ scans: ['1', '2'], photos: ['1'], old: [] });
  tidyIn(8);
  expect(ids()).toEqual([idOf(2)]);
  expect(folders()).toEqual({ scans: ['2'], photos: ['1'], old: [] });
});

test('the server tidies up when it starts', async () => {
  write(server.ctx.paths.scans, `${idOf(2)}.jpg`, 0);
  await server.app.ready();
  expect(folders()).toEqual({ scans: [], photos: [], old: ['2'] });
});

test('the photos of a deleted account go with it at once, those that wait for another database stay', async () => {
  await server.put(1, PHOTO, GUEST);
  await server.put(2, PHOTO, GUEST);
  await server.put(3);
  await server.ended(3);
  await server.ask('POST', 2, '/confirm', { user: GUEST, body: { printKey: CARD } });
  await confirm(3);
  write(server.ctx.paths.oldPhotos, `${idOf(4)}.jpg`, 0);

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
  expect(folders()).toEqual({ scans: ['3'], photos: ['3'], old: ['4'] });
});
