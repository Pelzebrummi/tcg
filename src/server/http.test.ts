import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import compress from '@fastify/compress';
import BetterSqlite3 from 'better-sqlite3';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HttpError, registerErrors } from './http.ts';

let app: FastifyInstance;
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  app = Fastify({ forceCloseConnections: true });
  registerErrors(app);
  await app.register(compress, { threshold: 1024 });
});
afterEach(async () => {
  await app.close();
  vi.restoreAllMocks();
});

test('a client that goes away before its answer is no error for the log', async () => {
  let answered = false;
  app.post('/slow', async () => {
    await sleep(150);
    answered = true;
    return { text: 'x'.repeat(5000) };
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const { port } = app.server.address() as AddressInfo;
  const headers = { 'content-type': 'application/json', 'accept-encoding': 'gzip' };
  const request = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/slow', headers });
  request.on('error', () => {}).end('{}');
  await sleep(50);
  request.destroy();
  await vi.waitFor(() => expect(answered).toBe(true));
  await sleep(100);
  expect(logged).not.toHaveBeenCalled();
});

test('an error that explains itself takes one line in the log', async () => {
  app.get('/later', async () => {
    throw new HttpError(503, 'later', 'Das geht gerade nicht.');
  });
  expect((await app.inject('/later')).json()).toEqual({ code: 'later', message: 'Das geht gerade nicht.' });
  expect(logged.mock.calls).toEqual([[expect.stringMatching(/GET \/later: Das geht gerade nicht\.$/)]]);
});

test('an unexpected error is logged with its place, but the client only gets a general message', async () => {
  app.get('/broken', async () => {
    throw new TypeError('secret detail');
  });
  const answer = await app.inject('/broken');
  expect(answer.statusCode).toBe(500);
  expect(answer.json()).toEqual({ code: 'internal', message: 'Auf dem Server ist ein Fehler aufgetreten.' });
  expect(logged.mock.calls[0]![0]).toMatch(/GET \/broken: TypeError: secret detail\n.*http\.test\.ts/s);
});

test.each([
  ['SQLITE_CORRUPT_INDEX', 'Starte den Container neu, das repariert den Kartenkatalog.'],
  ['SQLITE_FULL', 'Der Speicherplatz reicht nicht aus.'],
])('what the owner can do something about is named: %s', async (code, message) => {
  app.get('/broken', async () => {
    throw new BetterSqlite3.SqliteError('detail', code);
  });
  const answer = await app.inject('/broken');
  expect(answer.statusCode).toBe(500);
  expect(answer.json().message).toContain(message);
});
