import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { type TestContext, testContext } from './testing.ts';

describe('app', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await testContext();
    const web = path.join(ctx.config.dataDir, 'web');
    mkdirSync(path.join(web, 'assets'), { recursive: true });
    writeFileSync(path.join(web, 'index.html'), '<!doctype html><title>Kartei</title>');
    writeFileSync(path.join(web, 'sw.js'), '// worker');
    writeFileSync(path.join(web, 'assets', 'app-1a2b.js'), '// app');
    ctx.config = { ...ctx.config, webDir: web };
  });
  afterEach(() => ctx.close());

  test('reports its health and version', async () => {
    const app = await createApp(ctx);
    const answer = await app.inject('/api/health');
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toEqual({ ok: true, version: '1.0.0-test' });
    expect(answer.headers['x-kartei-version']).toBe('1.0.0-test');
    expect(answer.headers['strict-transport-security']).toBeUndefined();
    await app.close();
  });

  test('serves the web app, with long caching only for hashed files', async () => {
    const app = await createApp(ctx);
    const get = (url: string, accept = '*/*') => app.inject({ url, headers: { accept } });
    expect((await get('/')).headers['cache-control']).toBe('no-cache');
    expect((await get('/sw.js')).headers['cache-control']).toBe('no-cache');
    expect((await get('/assets/app-1a2b.js')).headers['cache-control']).toContain('immutable');
    const deep = await get('/sammlung/42', 'text/html');
    expect([deep.statusCode, deep.body]).toEqual([200, '<!doctype html><title>Kartei</title>']);
    await app.close();
  });

  test('allows a page nothing that is not from this server, and no other page may show it', async () => {
    const app = await createApp(ctx);
    for (const url of ['/', '/sw.js', '/api/health']) {
      const { headers } = await app.inject(url);
      expect(headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' });
      const rules = String(headers['content-security-policy']).split('; ');
      expect(rules).toEqual(expect.arrayContaining(["default-src 'none'", "script-src 'self'", "style-src 'self'"]));
      expect(rules).toContain("frame-ancestors 'none'");
    }
    await app.close();
  });

  test('answers unknown addresses with JSON, not with the app', async () => {
    const app = await createApp(ctx);
    for (const url of ['/api/nothing', '/assets/missing.js']) {
      const answer = await app.inject({ url, headers: { accept: 'text/html' } });
      if (url.startsWith('/api/')) {
        expect(answer.statusCode).toBeGreaterThanOrEqual(400);
        expect(answer.json()).toHaveProperty('message');
      }
    }
    const script = await app.inject({ url: '/assets/missing.js', headers: { accept: '*/*' } });
    expect(script.statusCode).toBe(404);
    await app.close();
  });

  test('leads back into the app from a sign-in page in front of it, and leaves a note for the app', async () => {
    const app = await createApp(ctx);
    const answer = await app.inject('/api/return');
    expect([answer.statusCode, answer.headers.location]).toEqual([302, '/']);
    expect(answer.cookies).toEqual([{ name: 'kartei_returned', value: '1', maxAge: 60, path: '/', sameSite: 'Lax' }]);
    await app.close();
  });

  test('does not wait forever for the rest of a request', async () => {
    const app = await createApp(ctx);
    // Node only keeps to a limit for the whole request that is longer than the one for its headers.
    expect(app.server.requestTimeout).toBeGreaterThan(app.server.headersTimeout);
    await app.close();
  });
});

describe('the address, protocol and host of a request', () => {
  const FORGED = '1.2.3.4';
  const CLIENT = '203.0.113.9';
  const HOST = 'kartei.example';
  // In each case the browser has tried to pass itself off as FORGED.
  test.each([
    {
      // Removes what the browser claims and connects from the same machine or through the gateway of Docker.
      from: 'Tailscale Serve',
      remoteAddress: '172.17.0.1',
      headers: {
        host: 'tower.tail1234.ts.net:8443',
        'x-forwarded-host': 'tower.tail1234.ts.net:8443',
        'x-forwarded-proto': 'https',
        'x-forwarded-for': '100.101.102.103',
        'tailscale-user-login': 'anna@example.org',
      },
      expected: { ip: '100.101.102.103', protocol: 'https', host: 'tower.tail1234.ts.net:8443' },
    },
    {
      from: 'a Cloudflare Tunnel in another container',
      remoteAddress: '172.18.0.5',
      headers: {
        host: HOST,
        'x-forwarded-proto': 'https',
        'x-forwarded-for': `${FORGED},${CLIENT}`,
        'cf-connecting-ip': CLIENT,
        'cf-visitor': '{"scheme":"https"}',
      },
      expected: { ip: CLIENT, protocol: 'https', host: HOST },
    },
    {
      from: 'Nginx Proxy Manager in another container',
      remoteAddress: '172.18.0.3',
      headers: {
        host: HOST,
        'x-forwarded-scheme': 'https',
        'x-forwarded-proto': 'https',
        'x-forwarded-for': `${FORGED}, ${CLIENT}`,
        'x-real-ip': CLIENT,
      },
      expected: { ip: CLIENT, protocol: 'https', host: HOST },
    },
    {
      from: 'Traefik or Caddy on another computer in the home network',
      remoteAddress: '192.168.1.5',
      headers: {
        host: HOST,
        'x-forwarded-host': HOST,
        'x-forwarded-proto': 'https',
        'x-forwarded-for': CLIENT,
      },
      expected: { ip: CLIENT, protocol: 'https', host: HOST },
    },
    {
      from: 'a tunnel that leads to a proxy',
      remoteAddress: '::ffff:172.18.0.3',
      headers: { host: HOST, 'x-forwarded-proto': 'https', 'x-forwarded-for': `${FORGED}, ${CLIENT}, 172.18.0.5` },
      expected: { ip: CLIENT, protocol: 'https', host: HOST },
    },
    {
      from: 'a browser that is connected directly',
      remoteAddress: CLIENT,
      headers: {
        host: HOST,
        'x-forwarded-host': 'evil.example',
        'x-forwarded-proto': 'https',
        'x-forwarded-for': FORGED,
      },
      expected: { ip: CLIENT, protocol: 'http', host: HOST },
    },
  ])('are right behind $from', async ({ remoteAddress, headers, expected }) => {
    const ctx = await testContext();
    const app = await createApp(ctx);
    app.get('/api/probe', { config: { public: true } }, async ({ ip, protocol, host }) => ({ ip, protocol, host }));
    expect((await app.inject({ url: '/api/probe', remoteAddress, headers })).json()).toEqual(expected);
    await app.close();
    ctx.close();
  });
});

test('configuration needs no environment and rejects nonsense', () => {
  expect(loadConfig({}).port).toBe(4280);
  expect(loadConfig({ KARTEI_BUILD: '0123456789abcdef' }).version).toMatch(/\+0123456$/);
  expect(() => loadConfig({ KARTEI_PORT: 'abc' })).toThrow('KARTEI_PORT');
});
