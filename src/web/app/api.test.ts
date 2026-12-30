import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ApiFailure, api, connection, newRequestId, serverVersion, signInNeeded, withQuery } from './api.ts';

const answer = (status: number, body?: unknown, headers?: Record<string, string>) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers });

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.useFakeTimers();
  connection.set(true);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const failure = async (request: Promise<unknown>): Promise<ApiFailure> => {
  const settled = request.then(
    () => null,
    (error: unknown) => error,
  );
  await vi.advanceTimersByTimeAsync(60_000);
  const error = await settled;
  expect(error).toBeInstanceOf(ApiFailure);
  return error as ApiFailure;
};

describe('requests', () => {
  test('send and receive JSON', async () => {
    fetchMock.mockResolvedValue(answer(200, { id: 7 }));
    expect(await api.post('/api/entries', { name: 'Glurak' })).toEqual({ id: 7 });
    const [path, init] = fetchMock.mock.calls[0]!;
    expect(path).toBe('/api/entries');
    expect(init).toMatchObject({ method: 'POST', body: '{"name":"Glurak"}' });
    expect(init?.headers).toMatchObject({ 'content-type': 'application/json' });
  });

  test('send photos unchanged', async () => {
    fetchMock.mockResolvedValue(answer(200, {}));
    const photo = new Blob(['x'], { type: 'image/jpeg' });
    await api.post('/api/scans', photo);
    expect(fetchMock.mock.calls[0]![1]?.body).toBe(photo);
    expect(fetchMock.mock.calls[0]![1]?.headers).toMatchObject({ 'content-type': 'image/jpeg' });
  });

  test('understand an answer without content', async () => {
    fetchMock.mockResolvedValue(answer(204));
    expect(await api.delete('/api/users/2')).toBeUndefined();
  });
});

test('request ids differ', () => {
  expect(newRequestId()).toMatch(/^[0-9a-f]{32}$/);
  expect(newRequestId()).not.toBe(newRequestId());
});

describe('failures', () => {
  test('carry the German message of the server', async () => {
    fetchMock.mockResolvedValue(answer(409, { code: 'conflict', message: 'Der Eintrag wurde inzwischen geändert.' }));
    const error = await failure(api.patch('/api/entries/7', {}));
    expect(error).toMatchObject({
      status: 409,
      code: 'conflict',
      message: 'Der Eintrag wurde inzwischen geändert.',
    });
  });

  test('of a proxy without a readable body are still explained', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502 }));
    expect((await failure(api.get('/api/status'))).message).toContain('502');
  });

  test('ask for a new sign-in only when the session is gone', async () => {
    const asked = vi.fn();
    const stop = signInNeeded.on(asked);
    const own = { 'x-kartei-version': '1.0.0' };
    fetchMock.mockResolvedValue(
      answer(401, { code: 'login-failed', message: 'Name oder Passwort stimmt nicht.' }, own),
    );
    await failure(api.post('/api/login', {}));
    expect(asked).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(answer(401, { code: 'login-required', message: 'Bitte melde dich an.' }, own));
    await failure(api.get('/api/collection'));
    expect(asked).toHaveBeenCalledOnce();
    stop();
  });
});

describe('lost connections', () => {
  test('reading is tried a second time without telling anyone', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('The network connection was lost.'));
    fetchMock.mockResolvedValueOnce(answer(200, [1]));
    const request = api.get('/api/reports');
    await vi.advanceTimersByTimeAsync(1000);
    expect(await request).toEqual([1]);
    expect(connection.get()).toBe(true);
  });

  test('writing is not repeated by itself', async () => {
    fetchMock.mockRejectedValue(new TypeError('Load failed'));
    expect(await failure(api.post('/api/changes/1/undo'))).toMatchObject({ status: 0, code: 'offline' });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(connection.get()).toBe(false);
  });

  test('writing that may be repeated names itself, so that the server knows it again', async () => {
    const keys = () => fetchMock.mock.calls.map(([, init]) => new Headers(init!.headers).get('idempotency-key'));
    fetchMock.mockRejectedValueOnce(new TypeError('Load failed'));
    fetchMock.mockImplementation(async () => answer(200, {}));
    const request = api.patch('/api/entries/7', {}, { repeatable: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(await request).toEqual({});
    await api.patch('/api/entries/7', {}, { repeatable: true });
    const [first, second, other] = keys();
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(second).toBe(first);
    expect(other).not.toBe(first);
    await api.get('/api/collection');
    expect(keys()[3]).toBeNull();
  });

  test('a proxy answers for a server that is away', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502 }));
    await failure(api.get('/api/status'));
    expect(connection.get()).toBe(false);
    // The same status from Kartei itself is about this one request.
    const body = { code: 'image-unavailable', message: 'Das Bild konnte nicht geladen werden.' };
    fetchMock.mockResolvedValue(answer(502, body, { 'x-kartei-version': '1.0.0' }));
    await failure(api.get('/api/status'));
    expect(connection.get()).toBe(true);
  });

  test('a server that never answers ends the wait', async () => {
    vi.useRealTimers();
    fetchMock.mockImplementation(
      (_path, init) =>
        new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))),
    );
    await expect(api.get('/api/status', { timeout: 20 })).rejects.toMatchObject({ code: 'timeout' });
  });

  test('a request the app cancelled is no failure', async () => {
    vi.useRealTimers();
    fetchMock.mockImplementation(
      (_path, init) =>
        new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason))),
    );
    const stop = new AbortController();
    const request = api.get('/api/catalog/search', { signal: stop.signal });
    stop.abort();
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    expect(connection.get()).toBe(true);
  });
});

describe('a sign-in page in front of Kartei', () => {
  const refusals: Record<string, () => Response> = {
    redirects: () => Object.defineProperty(new Response(null), 'type', { value: 'opaqueredirect' }),
    'answers with 401': () => new Response('Unauthorized', { status: 401 }),
  };
  const refuse = (how: string) => fetchMock.mockImplementation(async () => refusals[how]!());
  const assign = vi.spyOn(location, 'assign');
  beforeEach(() => void assign.mockReset());

  test.each(Object.keys(refusals))('appears when it %s', async (how) => {
    refuse(how);
    expect(await failure(api.get('/api/collection'))).toMatchObject({ code: 'access-page' });
    expect(assign).toHaveBeenCalledWith('/api/return');
  });

  test('is not opened again and again when it lets the browser through, but not the app', async () => {
    refuse('answers with 401');
    // What /api/return leaves behind for a minute.
    vi.spyOn(document, 'cookie', 'get').mockReturnValueOnce('kartei_returned=1');
    expect((await failure(api.get('/api/collection'))).message).toContain('lässt die App nicht durch');
    await failure(api.get('/api/collection'));
    expect(assign).not.toHaveBeenCalled();
    expect(connection.get()).toBe(false);

    fetchMock.mockResolvedValue(answer(200, {}, { 'x-kartei-version': '1.0.0' }));
    await api.get('/api/health');
    // From now on it is a session that has expired.
    refuse('answers with 401');
    await failure(api.get('/api/collection'));
    expect(assign).toHaveBeenCalledOnce();
  });
});

test('every answer announces the version of the server', async () => {
  const heard = vi.fn();
  const stop = serverVersion.on(heard);
  fetchMock.mockResolvedValue(answer(200, {}, { 'x-kartei-version': '1.0.0+abc1234' }));
  await api.get('/api/status');
  expect(heard).toHaveBeenCalledWith('1.0.0+abc1234');
  stop();
});

test('addresses leave out empty parameters', () => {
  expect(withQuery('/api/catalog/search', { q: 'Glurak ex', game: '', offset: 0, set: null })).toBe(
    '/api/catalog/search?q=Glurak+ex&offset=0',
  );
  expect(withQuery('/api/catalog/sets', {})).toBe('/api/catalog/sets');
});
