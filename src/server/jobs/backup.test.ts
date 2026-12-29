import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { addDays } from '#shared/days.ts';
import { type TestContext, TODAY, testContext } from '../testing.ts';
import { lastBackup, runBackup } from './backup.ts';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await testContext();
});
afterEach(() => ctx.close());
const files = () => readdirSync(ctx.paths.backups).sort();

test('writes a complete copy of the collection under the current day', () => {
  expect(lastBackup(ctx.paths)).toBeNull();
  expect(runBackup(ctx)).toBe('Sicherung vom 29.12.2026 erstellt.');
  expect(files()).toEqual(['kartei-2026-12-29.db']);
  expect(lastBackup(ctx.paths)).toBe(TODAY);
  const copy = new BetterSqlite3(path.join(ctx.paths.backups, 'kartei-2026-12-29.db'), { readonly: true });
  expect(copy.prepare('SELECT name FROM user ORDER BY id').pluck().all()).toEqual(['Anna', 'Ben']);
  copy.close();
});

test('keeps the newest 14 and leaves the copies from before updates alone', () => {
  writeFileSync(path.join(ctx.paths.backups, 'vor-update-2026.db'), '');
  for (let i = 1; i <= 16; i++) writeFileSync(path.join(ctx.paths.backups, `kartei-${addDays(TODAY, -i)}.db`), '');
  runBackup(ctx);
  expect(files()).toHaveLength(15);
  expect(files()[0]).toBe('kartei-2026-12-16.db');
  expect(files()).toContain('vor-update-2026.db');
});

test('a damaged copy is thrown away and costs no older one', () => {
  for (let i = 0; i < 15; i++) writeFileSync(path.join(ctx.paths.backups, `kartei-${addDays(TODAY, -i)}.db`), 'old');
  const damage = (file: string) => writeFileSync(file, Buffer.alloc(20_000, 'x'));
  expect(() => runBackup(ctx, damage)).toThrow('beschädigt');
  expect(files()).toHaveLength(15);
  expect(readFileSync(path.join(ctx.paths.backups, `kartei-${TODAY}.db`), 'utf8')).toBe('old');
});
