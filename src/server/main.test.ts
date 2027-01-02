import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { type AddressInfo, createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { expect, test, vi } from 'vitest';
import { ROOT } from './config.ts';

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
