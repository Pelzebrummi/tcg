import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { addDays } from '#shared/days.ts';
import { APP_MIGRATIONS } from '../db/app-schema.ts';
import { type TestContext, TODAY, testContext } from '../testing.ts';
import { lastBackup, runBackup, usableCopy } from './backup.ts';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await testContext();
});
afterEach(() => ctx.close());
const files = () => readdirSync(ctx.paths.backups).sort();

test('writes a complete copy of the collection under the current day', () => {
  expect(lastBackup(ctx.paths, TODAY)).toBeNull();
  expect(runBackup(ctx)).toBe('Sicherung vom 29.12.2026 erstellt.');
  expect(files()).toEqual(['kartei-2026-12-29.db']);
  expect(lastBackup(ctx.paths, TODAY)).toBe(TODAY);
  const copy = new BetterSqlite3(path.join(ctx.paths.backups, 'kartei-2026-12-29.db'), { readonly: true });
  expect(copy.prepare('SELECT name FROM user ORDER BY id').pluck().all()).toEqual(['Anna', 'Ben']);
  copy.close();
});

test('creates the folder again when somebody has moved it away', () => {
  rmSync(ctx.paths.backups, { recursive: true });
  expect(lastBackup(ctx.paths, TODAY)).toBeNull();
  runBackup(ctx);
  expect(lastBackup(ctx.paths, TODAY)).toBe(TODAY);
});

test('keeps the newest 14, five from before updates, and everything the app has not written itself', () => {
  const write = (name: string) => writeFileSync(path.join(ctx.paths.backups, name), '');
  for (let i = 1; i <= 16; i++) write(`kartei-${addDays(TODAY, -i)}.db`);
  for (let i = 1; i <= 7; i++) write(`vor-update-2026-12-0${i}T02-30-00-000Z.db`);
  // The day in the future comes from a clock that was wrong.
  const others = ['kartei-2026-12-02 - Kopie.db', 'kartei-gut.db', 'kartei-2031-01-01.db', 'vor-update-gut.db'];
  others.forEach(write);
  expect(lastBackup(ctx.paths, TODAY)).toBe('2026-12-28');
  runBackup(ctx);
  const left = files().filter((name) => !others.includes(name));
  expect(files()).toHaveLength(14 + 5 + others.length);
  expect(left[0]).toBe('kartei-2026-12-16.db');
  expect(left[14]).toBe('vor-update-2026-12-03T02-30-00-000Z.db');
});

test('a damaged copy is thrown away and costs no older one', () => {
  for (let i = 0; i < 15; i++) writeFileSync(path.join(ctx.paths.backups, `kartei-${addDays(TODAY, -i)}.db`), 'old');
  const damage = (file: string) => writeFileSync(file, Buffer.alloc(20_000, 'x'));
  expect(() => runBackup(ctx, damage)).toThrow('beschädigt');
  expect(files()).toHaveLength(15);
  expect(readFileSync(path.join(ctx.paths.backups, `kartei-${TODAY}.db`), 'utf8')).toBe('old');
});

test('finds the newest copy this version can open, also after two updates that changed the database', () => {
  const copy = (name: string, updates: number) => {
    const db = new BetterSqlite3(path.join(ctx.paths.backups, name));
    db.pragma(`user_version = ${APP_MIGRATIONS.length + updates}`);
    db.close();
  };
  copy('vor-update-2026-12-25T09-00-00-000Z.db', 0);
  copy('kartei-2026-12-26.db', 0);
  copy('kartei-2026-12-27.db', 0);
  copy('vor-update-2026-12-27T09-00-00-000Z.db', 0);
  copy('kartei-2026-12-28.db', 1);
  copy('vor-update-2026-12-28T09-00-00-000Z.db', 1);
  copy('kartei-2026-12-29.db', 2);
  writeFileSync(path.join(ctx.paths.backups, 'vor-update-2026-12-29T09-00-00-000Z.db'), 'damaged '.repeat(100));
  for (const name of [
    'vor-update-2026-12-27T09-00-00-000Z.db',
    'kartei-2026-12-27.db',
    'kartei-2026-12-26.db',
    'vor-update-2026-12-25T09-00-00-000Z.db',
  ]) {
    expect(usableCopy(ctx.paths, TODAY)).toBe(name);
    rmSync(path.join(ctx.paths.backups, name));
  }
  expect(usableCopy(ctx.paths, TODAY)).toBeNull();
  rmSync(ctx.paths.backups, { recursive: true });
  expect(usableCopy(ctx.paths, TODAY)).toBeNull();
});

test('finds a copy also while the clock is wrong', () => {
  const copy = (name: string) => writeFileSync(path.join(ctx.paths.backups, name), ctx.db.serialize());
  for (const day of ['2026-12-26', '2026-12-28', '2031-01-01']) copy(`kartei-${day}.db`);
  expect(usableCopy(ctx.paths, TODAY)).toBe('kartei-2026-12-28.db');
  for (const name of files().slice(0, 2)) rmSync(path.join(ctx.paths.backups, name));
  expect(usableCopy(ctx.paths, TODAY)).toBe('kartei-2031-01-01.db');
  // After a power cut a server can begin in the year 2015.
  copy('kartei-2026-12-28.db');
  rmSync(path.join(ctx.paths.backups, 'kartei-2031-01-01.db'));
  copy('kartei-2026-12-26.db');
  expect(usableCopy(ctx.paths, '2015-01-01')).toBe('kartei-2026-12-28.db');
});
