import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, connection } from '../../app/api.ts';
import { queryClient, scansQuery } from '../../app/queries.ts';
import { fakeServer, refusal } from '../../testing.tsx';
import { addPhoto, discardUnsent, forgetPhotos, openOutbox, outbox } from './outbox.ts';
import { pictureOf } from './scans.ts';
import { samplePhoto, sampleScan, setHidden } from './testing.tsx';

const { holds, holdUpdates } = vi.hoisted(() => {
  const holds = new Set<symbol>();
  const holdUpdates = () => {
    const hold = Symbol('hold');
    holds.add(hold);
    return () => holds.delete(hold);
  };
  return { holds, holdUpdates };
});
vi.mock('../../app/update.ts', () => ({ holdUpdates }));
const storage = vi.hoisted(() => ({ answers: true }));
vi.mock('idb-keyval', async (load) => {
  const real = await load<typeof import('idb-keyval')>();
  const delMany: typeof real.delMany = (...what) => (storage.answers ? real.delMany(...what) : new Promise(() => {}));
  return { ...real, delMany };
});

const unreachable = () => {
  throw new TypeError('Failed to fetch');
};
const states = () => outbox.get().map(({ state }) => state);
const known = () => queryClient.getQueryData(scansQuery.queryKey)?.map(({ id }) => id);
/** Lets everything happen that needs no more than this time. */
const pass = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);

let server: ReturnType<typeof fakeServer>;
const arrives = (id: string) => server.on(`PUT /api/scans/${id}`, sampleScan({ id, state: 'waiting', candidates: [] }));

beforeEach(async () => {
  // The storage of the test environment works with setImmediate.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  server = fakeServer({ 'GET /api/status': {} });
  queryClient.setQueryData(scansQuery.queryKey, []);
  connection.set(true);
  await openOutbox(1);
});
afterEach(async () => {
  await forgetPhotos();
  await pass();
  vi.useRealTimers();
  expect(holds.size).toBe(0);
});

test('a photo is sent as a JPEG from memory and then waits on the server', async () => {
  const id = addPhoto(samplePhoto('flamme'));
  arrives(id);
  expect(outbox.get()).toMatchObject([{ id, state: 'sending', preview: 'data:image/jpeg;base64,flamme' }]);
  expect(holds.size).toBe(1);
  await pass();
  const [sent] = server.sent(`PUT /api/scans/${id}`);
  expect(sent!.body).toBeInstanceOf(Blob);
  expect(sent!.body.type).toBe('image/jpeg');
  expect(await sent!.body.text()).toBe('flamme');
  expect(outbox.get()).toEqual([]);
  expect(known()).toEqual([id]);
  expect(pictureOf(id)).toBe('data:image/jpeg;base64,flamme');
  expect(holds.size).toBe(0);
});

describe('a photo that cannot be sent', () => {
  test('stays visible and follows as soon as the server has answered something else', async () => {
    const id = addPhoto(samplePhoto());
    server.on(`PUT /api/scans/${id}`, unreachable);
    await pass();
    expect(states()).toEqual(['waiting']);
    expect(holds.size).toBe(1);
    arrives(id);
    await api.get('/api/status');
    await pass(0);
    expect(outbox.get()).toEqual([]);
    expect(known()).toEqual([id]);
  });

  test('is tried again from time to time', async () => {
    const id = addPhoto(samplePhoto());
    server.on(`PUT /api/scans/${id}`, refusal(503, 'starting', 'Kartei startet gerade.'));
    await pass(20_000);
    const tries = server.sent(`PUT /api/scans/${id}`).length;
    expect(tries).toBeGreaterThan(2);
    expect(tries).toBeLessThan(7);
    expect(states()).toEqual(['waiting']);
    arrives(id);
    await pass(60_000);
    expect(outbox.get()).toEqual([]);
  });

  test('says what the server has answered, and only a refusal by Kartei itself is final', async () => {
    const id = addPhoto(samplePhoto());
    server.on(`PUT /api/scans/${id}`, refusal(500, 'internal', 'Der Speicherplatz reicht nicht aus.'));
    await pass();
    expect(outbox.get()).toMatchObject([{ state: 'waiting', message: 'Der Speicherplatz reicht nicht aus.' }]);
    server.on(`PUT /api/scans/${id}`, unreachable);
    await pass(10_000);
    expect(outbox.get()).toMatchObject([{ state: 'waiting', message: null }]);
    // A proxy knows no Kartei while the container is being exchanged.
    server.on(`PUT /api/scans/${id}`, new Response('404 page not found', { status: 404 }));
    await pass(30_000);
    expect(outbox.get()).toMatchObject([{ state: 'waiting', message: expect.stringContaining('404') }]);
    arrives(id);
    await pass(60_000);
    expect(known()).toEqual([id]);
  });

  test('is tried at once when one comes back to the app', async () => {
    const id = addPhoto(samplePhoto());
    server.on(`PUT /api/scans/${id}`, unreachable);
    await pass(100_000);
    arrives(id);
    setHidden(true);
    setHidden(false);
    await pass(0);
    expect(outbox.get()).toEqual([]);
  });

  test('is still there after iOS has closed the app, but only for the same person', async () => {
    const id = addPhoto(samplePhoto('glut'));
    server.on(`PUT /api/scans/${id}`, unreachable);
    await pass();
    vi.resetModules();
    const other = await import('./outbox.ts');
    await other.openOutbox(2);
    expect(other.outbox.get()).toEqual([]);
    vi.resetModules();
    const next = await import('./outbox.ts');
    arrives(id);
    await next.openOutbox(1);
    expect(next.outbox.get()).toMatchObject([{ id, preview: 'data:image/jpeg;base64,glut' }]);
    await pass();
    expect(next.outbox.get()).toEqual([]);
    expect(await server.sent(`PUT /api/scans/${id}`).at(-1)!.body.text()).toBe('glut');
  });
});

test('photos are sent one after the other, oldest first', async () => {
  const [first, second] = [addPhoto(samplePhoto('1')), addPhoto(samplePhoto('2'))];
  let finish = () => {};
  server.on(
    `PUT /api/scans/${first}`,
    () => new Promise((resolve) => (finish = () => resolve(sampleScan({ id: first })))),
  );
  arrives(second);
  await pass();
  expect(server.sent(`PUT /api/scans/${first}`)).toHaveLength(1);
  expect(server.sent(`PUT /api/scans/${second}`)).toHaveLength(0);
  finish();
  await pass();
  expect(known()).toEqual([first, second]);
});

test('a photo the server refuses says why and holds up nothing', async () => {
  const [bad, good] = [addPhoto(samplePhoto()), addPhoto(samplePhoto())];
  server.on(`PUT /api/scans/${bad}`, refusal(400, 'bad-request', 'Das Foto ist beschädigt.'));
  arrives(good);
  await pass();
  expect(outbox.get()).toMatchObject([{ id: bad, state: 'refused', message: 'Das Foto ist beschädigt.' }]);
  expect(known()).toEqual([good]);
  expect(holds.size).toBe(0);
});

describe('a photo that is discarded', () => {
  const deleted = new Response(null, { status: 204 });

  test('on its way is also deleted on the server', async () => {
    const id = addPhoto(samplePhoto());
    let finish = () => {};
    server.on(`PUT /api/scans/${id}`, () => new Promise((resolve) => (finish = () => resolve(sampleScan({ id })))));
    server.on(`DELETE /api/scans/${id}`, deleted);
    await pass();
    discardUnsent(id);
    expect(outbox.get()).toEqual([]);
    finish();
    await pass();
    expect(server.sent(`DELETE /api/scans/${id}`)).toHaveLength(1);
    expect(known()).toEqual([]);
  });

  test('after it seemed not to arrive is deleted as soon as the server answers, also after a restart', async () => {
    const id = addPhoto(samplePhoto());
    server.on(`PUT /api/scans/${id}`, unreachable);
    server.on(`DELETE /api/scans/${id}`, unreachable);
    await pass();
    discardUnsent(id);
    await pass();
    vi.resetModules();
    const next = await import('./outbox.ts');
    await next.openOutbox(1);
    await pass();
    expect([next.outbox.get(), next.isDiscarded(id)]).toEqual([[], true]);
    server.on(`DELETE /api/scans/${id}`, deleted);
    await pass(60_000);
    expect(next.isDiscarded(id)).toBe(false);
    const tries = server.sent(`DELETE /api/scans/${id}`).length;
    await pass(60_000);
    expect(server.sent(`DELETE /api/scans/${id}`)).toHaveLength(tries);
  });
});

test('signing out does not wait for ever when the storage of the device never answers', async () => {
  storage.answers = false;
  addPhoto(samplePhoto());
  const done = vi.fn();
  void forgetPhotos().then(done);
  await pass(1000);
  expect(done).not.toHaveBeenCalled();
  await pass(2000);
  expect(done).toHaveBeenCalled();
  storage.answers = true;
});
