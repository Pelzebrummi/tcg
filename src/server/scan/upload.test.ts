import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { ApiError } from '#shared/api.ts';
import { GUEST } from '../testing.ts';
import { writePart } from './files.ts';
import { idOf, PHOTO, type ScanTest, scanTest } from './testing.ts';

const MB = 1024 * 1024;

let server: ScanTest;
beforeEach(async () => {
  server = await scanTest();
});
afterEach(() => server.close());

/** A photo with so much noise that it hardly shrinks, like one of a dark room. */
let large: Buffer;
beforeAll(async () => {
  const [width, height] = [2400, 1800];
  large = await sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 90 })
    .toBuffer();
});

const stored = () => readdirSync(server.ctx.paths.scans);
const rows = () => server.ctx.db.prepare('SELECT count(*) FROM main.scan').pluck().get();

test('a photo is stored as it is, whatever type the phone calls it', async () => {
  expect(large.length).toBeGreaterThan(3 * MB);
  expect((await server.put(1, large)).status).toBe(200);
  expect(readFileSync(path.join(server.ctx.paths.scans, `${idOf(1)}.jpg`)).equals(large)).toBe(true);
  for (const [n, type] of [
    [2, 'application/octet-stream'],
    [3, 'application/json'],
    [4, undefined],
  ] as const) {
    expect((await server.ask('PUT', n, '', { body: PHOTO, type })).status).toBe(200);
  }
  expect(stored()).toHaveLength(4);
});

test('everything else is refused with a message that helps, and nothing is left behind', async () => {
  const picture = sharp(PHOTO);
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic'), Buffer.alloc(500)]);
  const tooLarge = Buffer.concat([large, Buffer.alloc(25 * MB - large.length)]);
  for (const [body, status, message] of [
    [Buffer.alloc(0), 400, 'leer'],
    [await picture.png().toBuffer(), 400, 'PNG'],
    [heic, 400, 'HEIC'],
    [await picture.webp().toBuffer(), 400, 'JPEG'],
    [Buffer.from('<html>'), 400, 'JPEG'],
    [large.subarray(0, large.length * 0.8), 400, 'beschädigt'],
    [tooLarge, 413, '20 MB'],
  ] as const) {
    const answer = await server.ask<ApiError>('PUT', 1, '', { body, type: 'image/jpeg' });
    expect([answer.status, answer.body.message]).toEqual([status, expect.stringContaining(message)]);
  }
  expect((await server.ask<ApiError>('PUT', 1)).body.message).toContain('leer');
  expect([stored(), rows()]).toEqual([[], 0]);
});

test('other routes keep their own limit', async () => {
  const answer = await server.ask('POST', 1, '/confirm', { body: { note: 'x'.repeat(3 * MB) } });
  expect(answer.status).toBe(413);
});

test('an id that is not one of ours is refused, because it becomes a file name', async () => {
  for (const id of ['1', idOf(1).toUpperCase().replace('0', 'G'), `${idOf(1)}0`, '..%2F..%2Fapp']) {
    const answer = await server.app.inject({ method: 'PUT', url: `/api/scans/${id}`, payload: PHOTO });
    expect(answer.statusCode).toBe(400);
  }
  expect(stored()).toEqual([]);
});

test('the same id again gives the same scan and keeps the first photo', async () => {
  const [first, second] = await Promise.all([server.put(1), server.put(1)]);
  expect([first.status, second.status]).toEqual([200, 200]);
  expect((await server.put(1, large)).status).toBe(200);
  expect(readFileSync(path.join(server.ctx.paths.scans, `${idOf(1)}.jpg`)).equals(PHOTO)).toBe(true);
  expect([stored(), rows()]).toEqual([[`${idOf(1)}.jpg`], 1]);
});

test('an id of somebody else is refused without a hint whose it is', async () => {
  await server.put(1);
  const answer = await server.ask<ApiError>('PUT', 1, '', { user: GUEST, body: large });
  expect(answer.status).toBe(409);
  expect(answer.body.message).not.toContain('Anna');
  expect(readFileSync(path.join(server.ctx.paths.scans, `${idOf(1)}.jpg`)).equals(PHOTO)).toBe(true);
});

test('a photo that cannot be written completely leaves nothing behind', async () => {
  const full = function* () {
    yield PHOTO;
    throw new Error('ENOSPC: no space left on device, write');
  };
  const file = path.join(server.ctx.paths.scans, `${idOf(1)}.jpg`);
  await expect(writePart(file, full() as unknown as Buffer)).rejects.toThrow('ENOSPC');
  expect(stored()).toEqual([]);
});

test('an upload that breaks off leaves nothing behind and is no error of the server', async () => {
  const errors = vi.spyOn(console, 'error');
  await server.app.listen({ port: 0, host: '127.0.0.1' });
  const { port } = server.app.server.address() as AddressInfo;
  const headers = { 'content-type': 'image/jpeg', 'content-length': large.length };
  const request = http.request({ host: '127.0.0.1', port, method: 'PUT', path: `/api/scans/${idOf(1)}`, headers });
  request.on('error', () => {});
  await new Promise<void>((sent) => request.write(large.subarray(0, 100_000), () => sent()));
  request.destroy();
  expect((await server.put(2)).status).toBe(200);
  expect(stored()).toEqual([`${idOf(2)}.jpg`]);
  expect(errors).not.toHaveBeenCalled();
});
