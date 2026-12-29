import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createApp } from '../app.ts';
import { type TestContext, testContext } from '../testing.ts';
import { requireAdmin } from './guard.ts';

const ANNA = { name: 'Anna', password: 'glurak-151' };
const DAY = 24 * 60 * 60 * 1000;

let ctx: TestContext;
let app: FastifyInstance;
let time: number;

const restart = async () => {
  await app?.close();
  app = await createApp(ctx);
};

beforeEach(async () => {
  time = Date.parse('2026-12-29T12:00:00Z');
  ctx = await testContext({ now: () => new Date(time) });
  ctx.db.exec('DELETE FROM main.user');
  await restart();
});
afterEach(async () => {
  await app.close();
  ctx.close();
});

type Answer = Awaited<ReturnType<typeof send>>;
const send = (method: InjectOptions['method'], url: string, more: Omit<InjectOptions, 'method' | 'url'> = {}) =>
  app.inject({ method, url, ...more });
const post = (url: string, payload?: object, headers: Record<string, string> = {}) =>
  send('POST', url, { ...(payload && { payload }), headers });

const tokenOf = (answer: Answer): string => {
  const cookie = answer.cookies.find((one) => one.name === 'kartei_session');
  if (!cookie?.value) throw new Error(`no session in: ${answer.statusCode} ${answer.body}`);
  return cookie.value;
};
const as = (token: string) => ({ cookie: `kartei_session=${token}` });
const setup = async () => tokenOf(await post('/api/setup', ANNA));
const login = async (credentials: object, headers = {}) => tokenOf(await post('/api/login', credentials, headers));
const addBen = async (admin: string) => {
  const answer = await post('/api/users', { name: 'Ben', password: 'turtok-009' }, as(admin));
  expect(answer.statusCode).toBe(201);
  return answer.json() as { id: number; name: string; admin: boolean };
};
const works = async (token: string) => (await send('GET', '/api/bootstrap', { headers: as(token) })).statusCode === 200;

/** Sends like a browser that keeps its cookies. */
const browser = (remoteAddress = '192.168.1.20') => {
  const jar = new Map<string, string>();
  return async (url: string, payload?: object) => {
    const cookie = [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    const answer = await send('POST', url, { ...(payload && { payload }), remoteAddress, headers: { cookie } });
    for (const { name, value } of answer.cookies) value ? jar.set(name, value) : jar.delete(name);
    return answer;
  };
};

describe('setup', () => {
  test('creates the first account as admin and signs it in', async () => {
    expect((await send('GET', '/api/session')).json()).toEqual({ state: 'setup', user: null, version: '1.0.0-test' });
    const answer = await post('/api/setup', { name: '  Anna ', password: ANNA.password });
    expect(answer.statusCode).toBe(200);
    const user = { id: expect.any(Number), name: 'Anna', admin: true };
    expect(answer.json()).toEqual({ state: 'ready', user, version: '1.0.0-test' });
    const session = await send('GET', '/api/session', { headers: as(tokenOf(answer)) });
    expect(session.json()).toEqual(answer.json());
    expect((await send('GET', '/api/session')).json()).toMatchObject({ state: 'login', user: null });
  });

  test('works exactly once, also with parallel requests', async () => {
    const answers = await Promise.all([
      post('/api/setup', ANNA),
      post('/api/setup', { name: 'Ben', password: 'turtok-009' }),
    ]);
    expect(answers.map((one) => one.statusCode).sort()).toEqual([200, 409]);
    expect(ctx.db.prepare('SELECT count(*) FROM main.user').pluck().get()).toBe(1);
    const again = await post('/api/setup', { name: 'Carl', password: 'bisasam-001' });
    expect(again.statusCode).toBe(409);
    expect(again.cookies).toEqual([]);
  });

  test('refuses names and passwords that are too short or too long, in German', async () => {
    const cases = [
      [{ ...ANNA, name: '   ' }, 'Namen'],
      [{ ...ANNA, name: 'x'.repeat(41) }, '40 Zeichen'],
      [{ ...ANNA, password: '1234567' }, 'mindestens 8 Zeichen'],
      [{ ...ANNA, password: 'x'.repeat(201) }, '200 Zeichen'],
    ] as const;
    for (const [credentials, message] of cases) {
      const answer = await post('/api/setup', credentials);
      expect([answer.statusCode, answer.json().message]).toEqual([400, expect.stringContaining(message)]);
    }
    for (const body of [{}, { name: 1, password: true }, [], undefined])
      expect((await post('/api/setup', body)).statusCode).toBe(400);
    expect((await send('GET', '/api/session')).json().state).toBe('setup');
  });
});

describe('the cookies', () => {
  const https = { 'x-forwarded-proto': 'https' };

  test('are out of reach for scripts and last 400 days', async () => {
    const { cookies } = await post('/api/setup', ANNA);
    expect(cookies.map((one) => one.name)).toEqual(['kartei_session', 'kartei_device']);
    for (const cookie of cookies) {
      expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 400 * 24 * 60 * 60 });
      expect(cookie).not.toHaveProperty('secure');
    }
  });

  test('over HTTPS are Secure and bound to this host', async () => {
    const { cookies } = await post('/api/setup', ANNA, https);
    expect(cookies.map((one) => one.name)).toEqual(['__Host-kartei_session', '__Host-kartei_device']);
    for (const cookie of cookies) {
      expect(cookie).toMatchObject({ secure: true, path: '/' });
      expect(cookie).not.toHaveProperty('domain');
    }
  });

  test('of an address with HTTPS and one without do not get in the way of each other', async () => {
    const sessionOf = (answer: Answer) => `${answer.cookies[0]!.name}=${answer.cookies[0]!.value}`;
    const safe = sessionOf(await post('/api/setup', ANNA, https));
    const plain = sessionOf(await post('/api/login', ANNA));
    const stateOf = async (cookie: string, headers = {}) =>
      (await send('GET', '/api/session', { headers: { cookie, ...headers } })).json().state;
    expect([await stateOf(plain), await stateOf(plain, https)]).toEqual(['ready', 'login']);
    // Over HTTPS a browser sends both.
    const left = await post('/api/logout', undefined, { cookie: `${plain}; ${safe}`, ...https });
    expect(left.cookies).toMatchObject([{ name: '__Host-kartei_session', value: '', secure: true, path: '/' }]);
    expect([await stateOf(plain), await stateOf(safe, https)]).toEqual(['ready', 'login']);
  });

  test('are stored only as a hash, the session with a readable device', async () => {
    const { cookies } = await post('/api/setup', ANNA, { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0)' });
    for (const { value } of cookies) expect(Buffer.from(value, 'base64url')).toHaveLength(32);
    const [session, device] = cookies.map(({ value }) => createHash('sha256').update(value).digest('hex'));
    expect(ctx.db.prepare('SELECT token_hash, device FROM main.session').all()).toEqual([
      { token_hash: session, device: 'iPhone' },
    ]);
    expect(ctx.db.prepare('SELECT token_hash FROM main.known_browser').pluck().all()).toEqual([device]);
  });

  test('of the session is renewed at most once a day', async () => {
    const token = await setup();
    const visit = () => send('GET', '/api/bootstrap', { headers: as(token) });
    time += DAY - 1;
    expect((await visit()).cookies).toEqual([]);
    time += 1;
    const renewed = await visit();
    expect(tokenOf(renewed)).toBe(token);
    expect(renewed.cookies[0]).toMatchObject({ maxAge: 400 * 24 * 60 * 60, httpOnly: true });
    expect((await visit()).cookies).toEqual([]);
  });

  test('end after 400 days without a visit', async () => {
    const token = await setup();
    time += 399 * DAY;
    expect(await works(token)).toBe(true);
    time += 401 * DAY;
    expect(await works(token)).toBe(false);
    await login(ANNA);
    for (const table of ['session', 'known_browser'])
      expect(ctx.db.prepare(`SELECT count(*) FROM main.${table}`).pluck().get()).toBe(1);
  });
});

describe('protection', () => {
  const routes: [InjectOptions['method'], string][] = [
    ['GET', '/api/bootstrap'],
    ['PATCH', '/api/settings'],
    ['POST', '/api/logout'],
    ['POST', '/api/password'],
    ['GET', '/api/users'],
    ['POST', '/api/users'],
    ['DELETE', '/api/users/1'],
    ['POST', '/api/users/1/password'],
    ['GET', '/api/future'],
    ['HEAD', '/api/future'],
    ['GET', '/%61pi/future'],
    ['GET', '/api/unknown'],
    ['DELETE', '/api/health'],
  ];

  test('every address below /api needs a session unless it is marked public', async () => {
    await setup();
    await restart();
    app.get('/api/future', async () => 'secret');
    for (const [method, url] of routes) {
      for (const headers of [{}, as('invalid'), as('')]) {
        const answer = await send(method, url, { headers });
        expect([method, url, answer.statusCode]).toEqual([method, url, 401]);
        // The app takes a 401 without it for one of a sign-in page in front of Kartei.
        expect(answer.headers['x-kartei-version']).toBe(ctx.config.version);
        if (method !== 'HEAD') expect(answer.json()).toMatchObject({ code: 'login-required' });
      }
    }
    expect((await send('GET', '/api/health')).statusCode).toBe(200);
    expect((await send('GET', '/api/session')).statusCode).toBe(200);
  });

  test('the web app itself stays reachable, also on deep links', async () => {
    const web = path.join(ctx.config.dataDir, 'web');
    mkdirSync(web);
    writeFileSync(path.join(web, 'index.html'), '<title>Kartei</title>');
    writeFileSync(path.join(web, 'sw.js'), '// worker');
    ctx.config = { ...ctx.config, webDir: web };
    await restart();
    for (const url of ['/', '/sw.js', '/sammlung/42', '/apitest'])
      expect((await send('GET', url, { headers: { accept: 'text/html' } })).statusCode).toBe(200);
    expect((await send('GET', '/api/unknown', { headers: { accept: 'text/html' } })).statusCode).toBe(401);
  });

  test('a signed-in user gets 404 for unknown addresses', async () => {
    const token = await setup();
    expect((await send('GET', '/api/unknown', { headers: as(token) })).statusCode).toBe(404);
  });

  test('requireAdmin keeps other accounts out and tells who is asking', async () => {
    const anna = await setup();
    await addBen(anna);
    const ben = await login({ name: 'Ben', password: 'turtok-009' });
    await restart();
    app.get('/api/future', { preHandler: requireAdmin }, async (request) => request.user);
    expect((await send('GET', '/api/future', { headers: as(anna) })).json()).toMatchObject({ name: 'Anna' });
    expect((await send('GET', '/api/future', { headers: as(ben) })).statusCode).toBe(403);
  });
});

describe('requests from other pages', () => {
  const host = 'kartei.example:8443';
  test.each([
    [{ 'sec-fetch-site': 'same-origin' }, 200],
    [{ 'sec-fetch-site': 'none' }, 200],
    [{ 'sec-fetch-site': 'cross-site' }, 403],
    [{ 'sec-fetch-site': 'same-site' }, 403],
    [{ 'sec-fetch-site': 'cross-site', origin: `https://${host}` }, 403],
    [{ origin: `https://${host}` }, 200],
    [{ origin: 'https://KARTEI.example:8443' }, 200],
    [{ origin: 'https://evil.example' }, 403],
    [{ origin: 'https://kartei.example' }, 403],
    [{ origin: 'null' }, 403],
    [{}, 200],
  ])('%j gives %i', async (headers, status) => {
    const answer = await post('/api/setup', ANNA, { host, ...headers } as Record<string, string>);
    expect(answer.statusCode).toBe(status);
    if (status === 403) {
      expect(answer.json()).toMatchObject({ code: 'foreign-origin', message: expect.stringContaining('Proxy') });
      expect((await send('GET', '/api/session')).json().state).toBe('setup');
    }
  });

  test('a spelled-out standard port and a forwarded host name are understood', async () => {
    const origin = 'https://kartei.example';
    const proto = { 'x-forwarded-proto': 'https' };
    expect((await post('/api/setup', ANNA, { host: 'kartei.example:443', origin, ...proto })).statusCode).toBe(200);
    const forwarded = { host: 'app:4280', 'x-forwarded-host': 'kartei.example', origin, ...proto };
    expect((await post('/api/login', ANNA, forwarded)).statusCode).toBe(200);
  });

  test('are refused for every changing method, but may read', async () => {
    const token = await setup();
    const headers = { ...as(token), 'sec-fetch-site': 'cross-site' };
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const)
      expect((await send(method, '/api/settings', { headers })).statusCode).toBe(403);
    expect((await send('GET', '/api/bootstrap', { headers })).statusCode).toBe(200);
  });
});

describe('login', () => {
  test('ignores case and surrounding blanks of the name, also for umlauts', async () => {
    await post('/api/setup', { name: 'Jörg', password: ANNA.password });
    const answer = await post('/api/login', { name: ' JÖRG ', password: ANNA.password });
    expect(answer.json()).toMatchObject({ state: 'ready', user: { name: 'Jörg' } });
  });

  test('answers the same for an unknown name and a wrong password', async () => {
    await setup();
    const wrong = await post('/api/login', { ...ANNA, password: 'falsch-falsch' });
    const unknown = await post('/api/login', { name: 'Niemand', password: 'falsch-falsch' });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json()).toMatchObject({ code: 'login-failed' });
    expect([unknown.statusCode, unknown.json()]).toEqual([wrong.statusCode, wrong.json()]);
    expect(wrong.cookies).toEqual([]);
  });

  test('takes about the same time for an unknown name', async () => {
    await setup();
    const measure = async (name: string) => {
      const start = performance.now();
      await post('/api/login', { name, password: 'falsch-falsch' });
      return performance.now() - start;
    };
    const known = await measure('Anna');
    expect(await measure('Niemand')).toBeGreaterThan(known / 4);
  });

  test('makes the sixth fast attempt wait, and lets the owner in afterwards', async () => {
    await setup();
    const wrong = { ...ANNA, password: 'falsch-falsch' };
    for (let i = 0; i < 5; i++) expect((await post('/api/login', wrong)).statusCode).toBe(401);
    const blocked = await post('/api/login', ANNA);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({
      code: 'too-many-attempts',
      message: expect.stringContaining('30 Sekunden'),
    });
    time += 30_000;
    expect((await post('/api/login', ANNA)).statusCode).toBe(200);
    expect((await post('/api/login', wrong)).statusCode).toBe(401);
  });

  test('counts per name across addresses and per address across names', async () => {
    await setup();
    const attempt = async (name: string, address: string) =>
      (await post('/api/login', { name, password: 'falsch-falsch' }, { 'x-forwarded-for': address })).statusCode;
    for (let i = 0; i < 5; i++) expect(await attempt('Anna', `10.0.0.${i}`)).toBe(401);
    expect(await attempt('ANNA', '10.0.0.99')).toBe(429);
    expect(await attempt('Ben', '10.0.0.98')).toBe(401);
    for (let i = 0; i < 4; i++) expect(await attempt(`Gast ${i}`, '10.0.0.98')).toBe(401);
    expect(await attempt('Carl', '10.0.0.98')).toBe(429);
  });

  test('refuses strangers when too many are waiting, without counting that against the name', async () => {
    await setup();
    const attempt = (name: string, password: string, i: number) =>
      send('POST', '/api/login', { payload: { name, password }, remoteAddress: `203.0.113.${i}` });
    const names = [...Array.from({ length: 22 }, (_, i) => `Gast ${i}`), ...Array(5).fill('Anna')];
    const answers = await Promise.all(names.map((name, i) => attempt(name, 'falsch-falsch', i)));
    expect(answers.map((one) => one.statusCode)).toEqual([...Array(22).fill(401), ...Array(5).fill(429)]);
    expect(answers.at(-1)!.json().message).toContain('zu viele gleichzeitig');
    expect((await attempt('Anna', ANNA.password, 200)).statusCode).toBe(200);
  });

  test('replaces the session of the same browser', async () => {
    const first = await setup();
    const second = await login(ANNA, as(first));
    expect([await works(first), await works(second)]).toEqual([false, true]);
  });
});

describe('strangers who guess', () => {
  const next = { name: 'Anna', password: 'neues-passwort' };
  const wrong = { name: 'Anna', password: 'falsch-falsch' };
  /** Afterwards the name is locked. */
  const guess = async () => {
    for (let i = 0; i < 5; i++) await browser(`203.0.113.${i}`)('/api/login', wrong);
    expect((await browser()('/api/login', ANNA)).statusCode).toBe(429);
  };

  test('do not lock out a browser that was signed in to the account before, also a shared one', async () => {
    const shared = browser();
    await addBen(tokenOf(await shared('/api/setup', ANNA)));
    await shared('/api/login', { name: 'Ben', password: 'turtok-009' });
    await shared('/api/logout');
    await guess();
    // It has five attempts of its own.
    for (let i = 0; i < 4; i++) expect((await shared('/api/login', wrong)).statusCode).toBe(401);
    expect((await shared('/api/login', ANNA)).statusCode).toBe(200);
    for (let i = 0; i < 5; i++) expect((await shared('/api/login', wrong)).statusCode).toBe(401);
    expect((await shared('/api/login', ANNA)).statusCode).toBe(429);
  });

  test('do not prevent a new password, and then only the browser it was set in is still known', async () => {
    const own = browser();
    const other = browser();
    await own('/api/setup', ANNA);
    await other('/api/login', ANNA);
    await guess();
    const change = { current: ANNA.password, next: next.password };
    expect((await own('/api/password', change)).statusCode).toBe(204);
    await own('/api/logout');
    expect((await own('/api/login', next)).statusCode).toBe(200);
    expect((await other('/api/login', next)).statusCode).toBe(429);
  });
});

test('logout ends the session and removes the cookie', async () => {
  const token = await setup();
  const other = await login(ANNA);
  const answer = await post('/api/logout', undefined, as(token));
  expect(answer.statusCode).toBe(204);
  expect(answer.cookies[0]).toMatchObject({ name: 'kartei_session', value: '', path: '/' });
  expect([await works(token), await works(other)]).toEqual([false, true]);
});

describe('changing the own password', () => {
  test('ends all other sessions of this user only', async () => {
    const anna = await setup();
    const phone = await login(ANNA);
    await addBen(anna);
    const ben = await login({ name: 'Ben', password: 'turtok-009' });
    const answer = await post('/api/password', { current: ANNA.password, next: 'neues-passwort' }, as(anna));
    expect(answer.statusCode).toBe(204);
    expect([await works(anna), await works(phone), await works(ben)]).toEqual([true, false, true]);
    expect((await post('/api/login', ANNA)).statusCode).toBe(401);
    expect((await post('/api/login', { ...ANNA, password: 'neues-passwort' })).statusCode).toBe(200);
  });

  test('needs the current password and a good new one', async () => {
    const anna = await setup();
    const change = (current: string, next: string) => post('/api/password', { current, next }, as(anna));
    const wrong = await change('falsch-falsch', 'neues-passwort');
    // Not 401: the session is fine and the app must not jump to the login page.
    expect([wrong.statusCode, wrong.json().code]).toEqual([400, 'wrong-password']);
    expect((await change(ANNA.password, 'kurz')).json().message).toContain('mindestens 8 Zeichen');
    for (let i = 0; i < 4; i++) await change('falsch-falsch', 'neues-passwort');
    expect((await change(ANNA.password, 'neues-passwort')).statusCode).toBe(429);
    // Only this session has to wait.
    expect((await post('/api/login', ANNA)).statusCode).toBe(200);
  });
});

describe('accounts', () => {
  test('the admin adds, lists and removes them', async () => {
    const anna = await setup();
    const ben = await addBen(anna);
    expect(ben).toEqual({ id: expect.any(Number), name: 'Ben', admin: false });
    const list = async () => (await send('GET', '/api/users', { headers: as(anna) })).json();
    expect(await list()).toEqual([{ id: expect.any(Number), name: 'Anna', admin: true }, ben]);
    const token = await login({ name: 'Ben', password: 'turtok-009' });
    expect((await send('DELETE', `/api/users/${ben.id}`, { headers: as(anna) })).statusCode).toBe(204);
    expect(await works(token)).toBe(false);
    expect(await list()).toHaveLength(1);
    expect(ctx.db.prepare('SELECT count(*) FROM main.known_browser').pluck().get()).toBe(1);
    expect((await send('DELETE', `/api/users/${ben.id}`, { headers: as(anna) })).statusCode).toBe(404);
  });

  test('a name can be used once, whatever its case', async () => {
    const anna = await setup();
    await post('/api/users', { name: 'Jörg', password: 'turtok-009' }, as(anna));
    for (const name of ['ANNA', 'jÖRG']) {
      const answer = await post('/api/users', { name, password: 'turtok-009' }, as(anna));
      expect([answer.statusCode, answer.json().message]).toEqual([409, expect.stringContaining('Namen')]);
    }
    const twice = await Promise.all(
      [1, 2].map(() => post('/api/users', { name: 'Ä', password: 'turtok-009' }, as(anna))),
    );
    expect(twice.map((one) => one.statusCode).sort()).toEqual([201, 409]);
  });

  test('nobody removes the own account', async () => {
    const anna = await setup();
    const { id } = (await send('GET', '/api/session', { headers: as(anna) })).json().user;
    expect((await send('DELETE', `/api/users/${id}`, { headers: as(anna) })).statusCode).toBe(400);
    expect(await works(anna)).toBe(true);
  });

  test('a new password from the admin ends the sessions of that user', async () => {
    const anna = await setup();
    const ben = await addBen(anna);
    const token = await login({ name: 'Ben', password: 'turtok-009' });
    const reset = (id: number | string, next: string) => post(`/api/users/${id}/password`, { next }, as(anna));
    expect((await reset(ben.id, 'schiggy-007')).statusCode).toBe(204);
    expect([await works(token), await works(anna)]).toEqual([false, true]);
    expect((await post('/api/login', { name: 'Ben', password: 'schiggy-007' })).statusCode).toBe(200);
    expect((await reset(ben.id, 'kurz')).statusCode).toBe(400);
    expect((await reset(4711, 'schiggy-007')).statusCode).toBe(404);
    expect((await reset('abc', 'schiggy-007')).statusCode).toBe(400);
    // The own password needs the current one, otherwise an unlocked device would be enough to take over the account.
    const { id } = (await send('GET', '/api/session', { headers: as(anna) })).json().user;
    expect((await reset(id, 'schiggy-007')).statusCode).toBe(400);
  });

  test('other accounts may not manage accounts', async () => {
    const anna = await setup();
    const { id } = await addBen(anna);
    const headers = as(await login({ name: 'Ben', password: 'turtok-009' }));
    const answers = await Promise.all([
      send('GET', '/api/users', { headers }),
      post('/api/users', { name: 'Carl', password: 'bisasam-001' }, headers),
      send('DELETE', `/api/users/${id}`, { headers }),
      post(`/api/users/${id}/password`, { next: 'schiggy-007' }, headers),
    ]);
    expect(answers.map((one) => one.statusCode)).toEqual([403, 403, 403, 403]);
    expect(ctx.db.prepare('SELECT count(*) FROM main.user').pluck().get()).toBe(2);
  });

  test('a login that is still running does not outlive the account', async () => {
    const anna = await setup();
    const ben = await addBen(anna);
    const running = post('/api/login', { name: 'Ben', password: 'turtok-009' });
    // The login is still computing its hash when the account disappears.
    await sleep(15);
    ctx.db.prepare('DELETE FROM main.user WHERE id = ?').run(ben.id);
    expect((await running).statusCode).toBe(401);
  });
});
