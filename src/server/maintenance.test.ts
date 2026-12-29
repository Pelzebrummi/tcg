import BetterSqlite3 from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MigrationError } from './db/open.ts';
import { openOrExplain } from './maintenance.ts';

const sqlite = (code: string) => new BetterSqlite3.SqliteError('broken on purpose', code);
const minute = () => vi.advanceTimersByTimeAsync(60_000);
let logged: string;

/** Lets the start fail and returns the page that explains it. */
const explain = async (open: () => Promise<string>) => {
  let opened: Promise<string> | undefined;
  const page = await new Promise<FastifyInstance>((resolve) => {
    opened = openOrExplain(open, '1.0.0', async (app) => {
      await app.ready();
      resolve(app);
    });
  });
  const message = async () => (await page.inject('/api/health')).json().message as string;
  return { page, message, opened: opened! };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  logged = '';
  vi.spyOn(console, 'error').mockImplementation((text) => {
    logged += `${text}\n`;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test.each<[string, unknown, string, boolean]>([
  ['a full disk', sqlite('SQLITE_FULL'), 'zu wenig Platz', true],
  ['a full disk during an update', new MigrationError('failed', 'x', sqlite('SQLITE_FULL')), 'zu wenig Platz', true],
  ['a folder that is read-only', Object.assign(new Error('x'), { code: 'EROFS' }), 'nicht lesen oder schreiben', true],
  ['damage', new MigrationError('unreadable', 'x', sqlite('SQLITE_NOTADB')), 'ist beschädigt', false],
  ['damage that shows up later', sqlite('SQLITE_CORRUPT'), 'ist beschädigt', false],
  ['a newer database', new MigrationError('newer', 'x'), 'neueren Version', false],
  ['a mistake in an update', new MigrationError('failed', 'x', new Error('x')), 'Das Update', false],
  ['something unknown', new Error('x'), 'Protokoll', true],
])('explains %s and tries again only when that can help', async (_, error, reason, again) => {
  const open = vi.fn(async () => {
    throw error;
  });
  const { message } = await explain(open);
  expect(await message()).toContain(reason);
  expect((await message()).includes('jede Minute')).toBe(again);
  await minute();
  expect(open).toHaveBeenCalledTimes(again ? 2 : 1);
});

test('starts by itself as soon as it works, and says meanwhile what is still wrong', async () => {
  const errors = [
    sqlite('SQLITE_FULL'),
    sqlite('SQLITE_FULL'),
    new MigrationError('unreadable', 'x', sqlite('SQLITE_CANTOPEN')),
  ];
  const { page, message, opened } = await explain(async () => {
    if (errors.length > 0) throw errors.shift();
    return 'the app';
  });
  await minute();
  expect(await message()).toContain('Platz');
  // Not a line every minute.
  expect(logged.match(/SQLITE_FULL/g)).toHaveLength(1);
  await minute();
  expect(await message()).toContain('nicht lesen oder schreiben');
  expect(logged).toContain('SQLITE_CANTOPEN');
  await minute();
  expect(await opened).toBe('the app');
  await expect(page.inject('/')).rejects.toThrow();
});

test('gives every request the same answer, also a photo that is sent now', async () => {
  const { page } = await explain(async () => {
    throw sqlite('SQLITE_FULL');
  });
  for (const type of ['image/jpeg', 'application/json']) {
    const answer = await page.inject({
      method: 'PUT',
      url: '/api/scans/1',
      headers: { 'content-type': type },
      payload: Buffer.alloc(3_000_000),
    });
    expect([answer.statusCode, answer.json().code]).toEqual([503, 'maintenance']);
  }
  const { statusCode, headers, body } = await page.inject('/sammlung');
  expect(statusCode).toBe(503);
  expect(headers).toMatchObject({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  for (const text of ['Kartei macht eine Pause', 'zu wenig Platz', 'jede Minute', 'Version 1.0.0'])
    expect(body).toContain(text);
});
