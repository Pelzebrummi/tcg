import { dehydrate } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { get } from 'idb-keyval';
import { beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import type { Collection } from '#shared/api.ts';
import { addDays, dayOf } from '#shared/days.ts';
import { sampleRow } from '#shared/report/sample.ts';
import { bootstrap, fakeServer, refusal } from '../testing.tsx';
import { App } from './App.tsx';
import { connection } from './api.ts';
import { applyChange } from './changes.ts';
import {
  bootstrapQuery,
  collectionQuery,
  createPersister,
  forgetEverything,
  persistOptions,
  queryClient,
} from './queries.ts';
import { router } from './router.ts';

const collection: Collection = { rows: [sampleRow({ quantity: 3 })] };
const answers = {
  'GET /api/bootstrap': bootstrap,
  'GET /api/collection': collection,
  'POST /api/history': { points: [] },
  'GET /api/health': { ok: true, version: '1.0.0' },
};
const signedOut = refusal(401, 'login-required', 'Bitte melde dich an.');
/** What a request meets while the server is away. */
const absences = [
  ['nobody answers', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['a proxy in front of it answers', () => Promise.resolve(new Response('Bad Gateway', { status: 502 }))],
] as const;

/** Closes the app. What it stores while it runs stays on the device. */
const closeApp = async (buster = persistOptions.buster!) => {
  const clientState = dehydrate(queryClient, persistOptions.dehydrateOptions);
  const timestamp = Date.now();
  await createPersister(0).persistClient({ timestamp, buster, clientState });
  await waitFor(async () => expect((await get('kartei-cache'))?.timestamp).toBe(timestamp));
  queryClient.clear();
};

const storeOnDevice = async () => {
  await queryClient.fetchQuery(bootstrapQuery);
  await queryClient.fetchQuery(collectionQuery);
  await closeApp();
};

beforeEach(async () => {
  await persistOptions.persister.removeClient();
  connection.set(true);
  router.tab('/');
});

describe.each(absences)('while the server is away and %s', (_, away) => {
  test('the app starts with the stored collection as often as it is opened, and says how old it is', async () => {
    fakeServer(answers);
    await storeOnDevice();
    vi.stubGlobal('fetch', away);
    const first = render(<App />);
    expect(await screen.findByRole('heading', { name: 'Übersicht' })).toBeTruthy();
    expect(await screen.findByText('3 Karten', { exact: false })).toBeTruthy();
    const line = await screen.findByText(/^Nicht verbunden/);
    expect(line.textContent).toMatch(/^Nicht verbunden, Stand \d\d:\d\d Uhr$/);

    // By now the refresh has failed as well, which must not cost the next start its data.
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    first.unmount();
    await closeApp();
    render(<App />);
    expect(await screen.findByText('3 Karten', { exact: false })).toBeTruthy();
  });

  test('the app notices by itself that it is back, and asks it for everything on screen', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    const server = fakeServer(answers);
    const online = fetch;
    render(<App />);
    await screen.findByText('3 Karten', { exact: false });
    expect(screen.queryByText(/^Nicht verbunden/)).toBe(null);

    vi.stubGlobal('fetch', away);
    void queryClient.invalidateQueries({ queryKey: collectionQuery.queryKey });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.getByText(/^Nicht verbunden/)).toBeTruthy();

    server.on('GET /api/collection', { ...collection, rows: [sampleRow({ quantity: 4 })] });
    vi.stubGlobal('fetch', online);
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(screen.queryByText(/^Nicht verbunden/)).toBe(null);
    expect(await screen.findByText('4 Karten', { exact: false })).toBeTruthy();
  });
});

describe('a window that gets the focus', () => {
  const today = dayOf(new Date());
  const marked = (quantity: number, etag: string) =>
    Response.json({ rows: [sampleRow({ quantity })] }, { headers: { etag } });
  const history = (value: number) => ({
    points: [
      { day: addDays(today, -1), value: 100 },
      { day: today, value },
    ],
  });
  const chart = () => screen.getByRole('slider', { name: 'Wert der Sammlung' }).getAttribute('aria-valuetext');
  /** The app is open, and the owner comes back to its window after some time. */
  const start = async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    const server = fakeServer({
      ...answers,
      'GET /api/collection': marked(3, 'W/"a"'),
      'POST /api/history': history(300),
    });
    render(<App />);
    await screen.findByText('3 Karten', { exact: false });
    await waitFor(() => expect(chart()).toContain('3,00'));
    const asked = () => server.sent('GET /api/collection').length;
    const comeBack = async (seconds: number) => {
      await act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
      const before = asked();
      dispatchEvent(new Event('focus'));
      await act(() => vi.advanceTimersByTimeAsync(500));
      return asked() - before;
    };
    return { server, comeBack };
  };

  test('shows what another device has saved, and does not ask at every change of windows', async () => {
    const { server, comeBack } = await start();
    server.on('GET /api/collection', marked(4, 'W/"b"'));
    server.on('POST /api/history', history(400));
    expect(await comeBack(1)).toBe(0);
    expect(await comeBack(10)).toBe(1);
    expect(screen.getByText('4 Karten', { exact: false })).toBeTruthy();
    expect(chart()).toContain('4,00');
    server.on('GET /api/collection', new Response(null, { status: 304 }));
    expect(await comeBack(10)).toBe(1);
    expect(screen.getByText('4 Karten', { exact: false })).toBeTruthy();
  });

  test('does not load the whole collection after every change that was made in it', async () => {
    const { comeBack } = await start();
    act(() => void applyChange({ changeId: 1, rows: [sampleRow({ quantity: 5 })], removed: [] }));
    expect(await comeBack(10)).toBe(0);
    expect(await comeBack(60)).toBe(1);
  });
});

test('after an update that changes the answers of the server nothing of the old ones is read', async () => {
  fakeServer(answers);
  expect(persistOptions.buster).toBe(__DATA_SHAPE__);
  await queryClient.fetchQuery(bootstrapQuery);
  await closeApp('another shape');
  vi.stubGlobal('fetch', absences[0][1]);
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Das ließ sich nicht laden' })).toBeTruthy();
});

test('a storage of the device that does not answer holds up nobody, and what it has stays there', async () => {
  fakeServer(answers);
  await storeOnDevice();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  onTestFinished(() => void vi.useRealTimers());
  const read = vi.spyOn(IDBObjectStore.prototype, 'get').mockReturnValue({} as IDBRequest);
  onTestFinished(() => read.mockRestore());
  vi.stubGlobal('fetch', absences[0][1]);
  render(<App />);
  await act(() => vi.advanceTimersByTimeAsync(2000));
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(screen.getByRole('heading', { name: 'Das ließ sich nicht laden' })).toBeTruthy();
  read.mockRestore();
  expect((await get('kartei-cache')).clientState.queries).toHaveLength(2);

  const remove = vi.spyOn(IDBDatabase.prototype, 'transaction').mockReturnValue({
    objectStore: () => ({ delete: () => {}, transaction: {} }),
  } as unknown as IDBTransaction);
  onTestFinished(() => remove.mockRestore());
  const isForgotten = vi.fn();
  void forgetEverything().then(isForgotten);
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(isForgotten).toHaveBeenCalled();
});

test('when the session has ended, signing in leads back to the same screen', async () => {
  const user = userEvent.setup();
  const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
  onTestFinished(() => reload.mockRestore());
  const server = fakeServer(answers);
  await storeOnDevice();
  const first = render(<App />);
  await screen.findByRole('heading', { name: 'Übersicht' });
  // Several requests are refused at the same time.
  server.on('GET /api/bootstrap', signedOut);
  server.on('GET /api/status', signedOut);
  await user.click(screen.getByRole('link', { name: 'Mehr' }));
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  // Nothing of the person stays on the device.
  expect(await get('kartei-cache')).toBe(undefined);
  first.unmount();

  server.on('GET /api/session', { state: 'login' });
  server.on('POST /api/login', () => {
    server.on('GET /api/bootstrap', bootstrap);
    server.on('GET /api/status', { games: [], jobs: [], danger: null, warnings: [], lastBackup: null });
    return { state: 'ready' };
  });
  render(<App />);
  await user.type(await screen.findByLabelText('Name'), 'Anna');
  await user.type(screen.getByLabelText('Passwort'), 'geheim-genug{Enter}');
  expect(await screen.findByRole('heading', { name: 'Mehr' })).toBeTruthy();
  expect(reload).toHaveBeenCalledTimes(1);
});
