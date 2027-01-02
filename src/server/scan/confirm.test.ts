import { rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ApiError, ChangeResult, Collection, ScanInfo } from '#shared/api.ts';
import { OWNER } from '../testing.ts';
import { CARD, found, idOf, OTHER_CARD, PHOTO, type ScanTest, scanTest } from './testing.ts';

let server: ScanTest;
beforeEach(async () => {
  server = await scanTest();
});
afterEach(async () => {
  vi.restoreAllMocks();
  await server.close();
});

const confirm = async (n: number, body: object = { printKey: CARD }) => {
  const answer = await server.ask<ChangeResult>('POST', n, '/confirm', { body });
  expect(answer.status).toBe(200);
  return answer.body;
};
const undo = async (id: number) =>
  (await server.app.inject({ method: 'POST', url: `/api/changes/${id}/undo` })).json<ChangeResult>();
const collection = async () => (await server.app.inject('/api/collection')).json<Collection>().rows;
const keepPhotos = (keepPhotos: boolean) =>
  server.ctx.db.prepare('UPDATE main.user SET settings = ? WHERE id = ?').run(JSON.stringify({ keepPhotos }), OWNER.id);

test('a confirmed scan becomes an entry with its photo and disappears from the list', async () => {
  await server.put(1);
  await server.ended(1);
  const { rows } = await confirm(1, { printKey: CARD, quantity: 3, condition: 'GD' });
  expect(rows).toMatchObject([{ printKey: CARD, quantity: 3, condition: 'GD', photo: `${idOf(1)}.jpg` }]);
  expect(server.files(1).photos).toBe(true);
  const photo = await server.app.inject(`/api/photos/${rows[0]!.photo}`);
  expect(photo.rawPayload.equals(PHOTO)).toBe(true);
  expect((await server.app.inject('/api/scans')).json()).toEqual([]);
  expect((await server.ask('GET', 1)).status).toBe(404);
});

test('confirming twice counts once and gives the same answer', async () => {
  await server.put(1);
  const [first, second] = await Promise.all([confirm(1), confirm(1)]);
  expect(second).toEqual(first);
  expect(await confirm(1, { printKey: OTHER_CARD, quantity: 5 })).toEqual(first);
  expect(await collection()).toMatchObject([{ printKey: CARD, quantity: 1 }]);
  expect(server.files(1).photos).toBe(true);
});

test('the entry gets no photo when the settings do not want it', async () => {
  keepPhotos(false);
  await server.put(1);
  expect((await confirm(1)).rows[0]!.photo).toBeNull();
  expect(server.files(1).photos).toBe(false);
});

test('a line that already has a photo keeps it', async () => {
  await server.put(1);
  await server.put(2);
  await confirm(1);
  const { rows } = await confirm(2);
  expect(rows).toMatchObject([{ quantity: 2, photo: `${idOf(1)}.jpg` }]);
  expect([server.files(1).photos, server.files(2).photos]).toEqual([true, false]);
});

test('a refused confirmation changes nothing', async () => {
  await server.put(1);
  for (const body of [{ printKey: 'pokemon/german/gone/001' }, { printKey: CARD, quantity: 0 }, {}]) {
    const answer = await server.ask<ApiError>('POST', 1, '/confirm', { body });
    expect([answer.status >= 400, answer.status < 500, answer.body.message.length > 10]).toEqual([true, true, true]);
  }
  expect((await server.ask('POST', 1, '/confirm')).status).toBe(400);
  expect(await collection()).toEqual([]);
  expect(server.files(1)).toEqual({ scans: true, photos: false });
  expect((await server.ended(1)).state).toBe('done');
});

test('a card found by hand can be confirmed without a result of the recognition', async () => {
  server.recognise = () => new Promise(() => {});
  await server.put(1);
  const manual = { game: 'pokemon', name: 'Nicht im Katalog', setName: '', number: null, rarity: null };
  expect((await confirm(1, { manual })).rows).toMatchObject([{ name: 'Nicht im Katalog', photo: `${idOf(1)}.jpg` }]);
});

test('a photo of a box can be entered as a product by hand', async () => {
  await server.put(1);
  const manual = {
    game: 'pokemon',
    name: 'Glurak Kollektion',
    setName: '',
    number: null,
    rarity: null,
    product: 'box',
  };
  expect((await confirm(1, { manual })).rows).toMatchObject([{ product: 'box', condition: 'SEALED' }]);
});

test('after undo the photo waits again with its result, and the next confirmation counts', async () => {
  keepPhotos(false);
  await server.put(1);
  await server.ended(1);
  for (const card of [{ printKey: CARD }, { printKey: OTHER_CARD, quantity: 2 }]) {
    const added = await confirm(1, card);
    expect(await confirm(1, card)).toEqual(added);
    expect(await collection()).toMatchObject([card]);
    expect((await undo(added.changeId)).removed).toHaveLength(1);
    expect(await collection()).toEqual([]);
    const [scan] = (await server.app.inject('/api/scans')).json<ScanInfo[]>();
    expect(scan).toMatchObject({
      id: idOf(1),
      state: 'done',
      certainty: 'sure',
      candidates: [{ print: { key: CARD } }],
    });
    expect((await server.app.inject(`/api/scans/${idOf(1)}/photo`)).statusCode).toBe(200);
  }
});

test('a photo that was confirmed before it was recognised is recognised after undo', async () => {
  let release = () => {};
  server.recognise = () =>
    new Promise((resolve) => {
      release = () => resolve(found(CARD));
    });
  await server.put(1);
  const { changeId } = await confirm(1);
  release();
  server.recognise = async () => found(CARD);
  await undo(changeId);
  expect((await server.app.inject(`/api/scans/${idOf(1)}?wait=1`)).json()).toMatchObject({ state: 'done' });
});

test('a photo that is missing on the disk does not stand in the way of the card', async () => {
  await server.put(1);
  await server.ended(1);
  rmSync(path.join(server.ctx.paths.scans, `${idOf(1)}.jpg`));
  expect((await confirm(1)).rows).toMatchObject([{ quantity: 1, photo: null }]);
});

test('a photo that cannot be copied leaves everything as it was', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await server.put(1);
  rmSync(server.ctx.paths.photos, { recursive: true });
  expect((await server.ask('POST', 1, '/confirm', { body: { printKey: CARD } })).status).toBe(500);
  expect(await collection()).toEqual([]);
  expect((await server.ended(1)).state).toBe('done');
  expect(server.files(1).scans).toBe(true);
});
