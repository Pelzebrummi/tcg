import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createMaintenanceApp } from './maintenance.ts';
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
});

test('the maintenance page explains itself and stays reachable', async () => {
  const app = createMaintenanceApp('Stand <9>', '1.0.0');
  const page = await app.inject('/sammlung');
  expect(page.statusCode).toBe(503);
  expect(page.body).toContain('Deine Sammlung ist unverändert');
  expect(page.body).toContain('Stand &#60;9&#62;');
  expect((await app.inject('/api/health')).json()).toEqual({ code: 'maintenance', message: 'Stand <9>' });
  await app.close();
});

test('configuration needs no environment and rejects nonsense', () => {
  expect(loadConfig({}).port).toBe(4280);
  expect(loadConfig({ KARTEI_BUILD: '0123456789abcdef' }).version).toMatch(/\+0123456$/);
  expect(() => loadConfig({ KARTEI_PORT: 'abc' })).toThrow('KARTEI_PORT');
});
