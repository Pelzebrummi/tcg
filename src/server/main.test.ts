import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { type AddressInfo, connect, createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ROOT } from './config.ts';
import { APP_MIGRATIONS } from './db/app-schema.ts';

const freePort = async () => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
};
/** Like a kernel that was started with ipv6.disable=1. */
const NO_IPV6 = `process.binding('tcp_wrap').TCP.prototype.bind6 = () => process.binding('uv').UV_EAFNOSUPPORT`;

test('a collection that cannot be opened ends on the maintenance page, also without IPv6', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-main-'));
  writeFileSync(path.join(dir, 'app.db'), 'garbage '.repeat(1000));
  const port = await freePort();
  const preload = `data:text/javascript,${encodeURIComponent(NO_IPV6)}`;
  const server = spawn(process.execPath, ['--import', preload, path.join(ROOT, 'src/server/main.ts')], {
    env: { ...process.env, KARTEI_DATA: dir, KARTEI_PORT: String(port) },
    stdio: 'ignore',
  });
  const ended = once(server, 'exit');
  try {
    const ask = () => fetch(`http://127.0.0.1:${port}/api/health`);
    const early = ended.then(([code]) => Promise.reject(new Error(`The server has ended with code ${code}.`)));
    const answer = await Promise.race([vi.waitFor(ask, { timeout: 15_000, interval: 50 }), early]);
    expect(answer.status).toBe(503);
    expect(await answer.json()).toMatchObject({ code: 'maintenance', message: expect.stringContaining('beschädigt') });
  } finally {
    server.kill();
    await ended;
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}, 20_000);

describe('inside the desktop program', () => {
  /** Starts the server the way the launcher does. It ends with its standard input. */
  const start = async (dir: string) => {
    const port = await freePort();
    const server = spawn(process.execPath, [path.join(ROOT, 'src/server/main.ts')], {
      // No catalogue is fetched: every address outside is refused.
      env: {
        ...process.env,
        KARTEI_DATA: dir,
        KARTEI_PORT: String(port),
        KARTEI_DESKTOP: '1',
        NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent("globalThis.fetch = () => Promise.reject(new Error('offline'))")}`,
      },
      stdio: ['pipe', 'ignore', 'inherit'],
    });
    const ended = once(server, 'exit');
    kill = () => {
      server.kill();
      return ended;
    };
    const ask = () => fetch(`http://127.0.0.1:${port}/api/health`);
    const early = ended.then(([code]) => Promise.reject(new Error(`The server has ended with code ${code}.`)));
    const answer = await Promise.race([vi.waitFor(ask, { timeout: 15_000, interval: 50 }), early]);
    early.catch(() => {});
    return { port, server, ended, answer };
  };
  let dir: string;
  let kill: () => Promise<unknown>;
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-desktop-'));
  });
  afterEach(async () => {
    await kill();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  test('listens on this computer only and ends with the launcher', async () => {
    const { port, server, ended, answer } = await start(dir);
    expect(answer.status).toBe(200);
    const outside = Object.values(os.networkInterfaces())
      .flat()
      .find((one) => one?.family === 'IPv4' && !one.internal)?.address;
    if (outside) {
      const reached = new Promise((resolve) => {
        const socket = connect(port, outside, () => resolve(true)).on('error', () => resolve(false));
        socket.setTimeout(1000, () => resolve(false)).unref();
      });
      expect(await reached).toBe(false);
    }
    server.stdin!.end();
    expect((await ended)[0]).toBe(0);
  }, 20_000);

  test('explains trouble without naming a container', async () => {
    writeFileSync(path.join(dir, 'app.db'), 'garbage '.repeat(1000));
    mkdirSync(path.join(dir, 'backups'));
    const copy = new BetterSqlite3(path.join(dir, 'backups', 'kartei-2026-12-31.db'));
    copy.pragma(`user_version = ${APP_MIGRATIONS.length}`);
    copy.close();
    const { server, ended, answer } = await start(dir);
    const { message } = (await answer.json()) as { message: string };
    expect(message).toContain('Schließe Kartei.');
    expect(message).toContain(dir);
    expect(message).not.toMatch(/Container|Watchtower|Installationsanleitung/);
    server.stdin!.end();
    await ended;
  }, 20_000);
});
