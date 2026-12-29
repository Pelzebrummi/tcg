import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createNet } from './net.ts';

let server: Server;
let base: string;
let dir: string;
let handle: RequestListener;
let seen: { range: string | undefined; agent: string | undefined }[];

beforeEach(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-net-'));
  seen = [];
  server = createServer((request, response) => {
    seen.push({ range: request.headers.range, agent: request.headers['user-agent'] });
    handle(request, response);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  rmSync(dir, { recursive: true, force: true });
});

const net = createNet('1.2.3+abc', [1, 1, 1]);
const body = Buffer.from('0123456789'.repeat(1000));
const sha256 = createHash('sha256').update(body).digest('hex');

describe('get', () => {
  test('introduces itself without personal data and retries temporary failures', async () => {
    handle = (_request, response) => response.writeHead(seen.length < 3 ? 503 : 200).end('ok');
    expect(await (await net.get(`${base}/a`)).text()).toBe('ok');
    expect(seen).toHaveLength(3);
    expect(seen[0]!.agent).toBe('Kartei/1.2.3 (self-hosted card collection)');
  });
  test('gives up on permanent failures at once and on others after four attempts', async () => {
    handle = (_request, response) => response.writeHead(404).end();
    await expect(net.get(`${base}/a`)).rejects.toMatchObject({ status: 404 });
    expect(seen).toHaveLength(1);
    handle = (_request, response) => response.writeHead(500).end();
    await expect(net.get(`${base}/a`)).rejects.toMatchObject({ status: 500 });
    expect(seen).toHaveLength(5);
  });
  test('stops waiting for a silent server', async () => {
    handle = () => {};
    await expect(net.get(`${base}/a`, { timeoutMs: 50, attempts: 1 })).rejects.toThrow('nicht erreichbar');
  });
});

describe('download', () => {
  const file = () => path.join(dir, 'file.bin');

  test('continues where an interrupted download stopped', async () => {
    writeFileSync(`${file()}.part`, body.subarray(0, 4000));
    handle = (request, response) => {
      const from = Number(/bytes=(\d+)-/.exec(request.headers.range ?? '')?.[1] ?? 0);
      response.writeHead(from ? 206 : 200, { 'content-length': body.length - from }).end(body.subarray(from));
    };
    await net.download(`${base}/file`, file(), { sha256 });
    expect(seen[0]!.range).toBe('bytes=4000-');
    expect(readFileSync(file()).equals(body)).toBe(true);
    expect(existsSync(`${file()}.part`)).toBe(false);
  });
  test('recovers when the connection breaks in the middle', async () => {
    handle = (request, response) => {
      const from = Number(/bytes=(\d+)-/.exec(request.headers.range ?? '')?.[1] ?? 0);
      response.writeHead(from ? 206 : 200, { 'content-length': body.length - from });
      if (seen.length === 1) response.write(body.subarray(0, 3000), () => setTimeout(() => response.destroy(), 20));
      else response.end(body.subarray(from));
    };
    await net.download(`${base}/file`, file(), { sha256 });
    expect(readFileSync(file()).equals(body)).toBe(true);
  });
  test('never accepts a file with a wrong checksum', async () => {
    handle = (_request, response) => response.writeHead(200).end('something else');
    await expect(net.download(`${base}/file`, file(), { sha256 })).rejects.toThrow('Prüfsumme');
    expect(existsSync(file())).toBe(false);
    expect(existsSync(`${file()}.part`)).toBe(false);
  });
  test('starts again when the partial file is longer than the real one', async () => {
    writeFileSync(`${file()}.part`, Buffer.alloc(20_000));
    handle = (request, response) => {
      if (request.headers.range) response.writeHead(416).end();
      else response.writeHead(200, { 'content-length': body.length }).end(body);
    };
    await net.download(`${base}/file`, file(), { sha256 });
    expect(readFileSync(file()).equals(body)).toBe(true);
  });
});
