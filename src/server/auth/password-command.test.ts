import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ROOT } from '../config.ts';
import { type TestContext, testContext } from '../testing.ts';
import { verifyPassword } from './passwords.ts';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await testContext();
});
afterEach(() => ctx.close());

const run = (args: string[], dataDir = ctx.config.dataDir) =>
  new Promise<{ code: number; out: string; err: string }>((resolve) => {
    execFile(
      process.execPath,
      [path.join(ROOT, 'src/server/cli/password.ts'), ...args],
      { env: { ...process.env, KARTEI_DATA: dataDir } },
      (error, out, err) => resolve({ code: error ? Number(error.code) : 0, out, err }),
    );
  });

const stored = (id: number) => ctx.db.prepare('SELECT password FROM main.user WHERE id = ?').pluck().get(id) as string;

test('sets a new password while the server is running and ends the sessions', async () => {
  const add = ctx.db.prepare(`INSERT INTO main.session VALUES (?, ?, 'iPhone', '2026-12-29', '2026-12-29')`);
  add.run('a', 1);
  add.run('b', 2);
  ctx.db.exec(`INSERT INTO main.known_browser VALUES ('c', 1, '2026-12-29'), ('d', 2, '2026-12-29')`);
  const { code, out } = await run(['anna']);
  expect(code).toBe(0);
  const password = /[a-z2-9]{4}(-[a-z2-9]{4}){3}/.exec(out)?.[0] ?? '';
  expect(out.split(password)).toHaveLength(2);
  expect(await verifyPassword(password, stored(1))).toBe(true);
  expect(stored(2)).toBe('unusable');
  for (const table of ['session', 'known_browser'])
    expect(ctx.db.prepare(`SELECT user_id FROM main.${table}`).pluck().all()).toEqual([2]);
});

test('lists the names when the name is missing or unknown, and changes nothing', async () => {
  for (const args of [[], ['Carl']]) {
    const { code, err } = await run(args);
    expect(code).toBe(1);
    expect(err).toContain('Anna');
    expect(err).toContain('Ben');
  }
  expect(stored(1)).toBe('unusable');
});

test('does not create a database in a wrong folder', async () => {
  const wrong = path.join(ctx.config.dataDir, 'leer');
  const { code, err } = await run(['Anna'], wrong);
  expect(code).toBe(1);
  expect(err).toContain('keine Datenbank');
  expect(existsSync(wrong)).toBe(false);
});
