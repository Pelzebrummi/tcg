import { QueryObserver } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import type { ChangeResult } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { fakeServer, refusal, show } from '../testing.tsx';
import { addEntry, applyChange, changeEntry, changeMany, removeEntries, toastWithUndo, undoChange } from './changes.ts';
import { collectionQuery, queryClient } from './queries.ts';
import { unansweredChanges, withChanges } from './unanswered.ts';

const row = (id: number, more: Partial<CollectionRow> = {}) =>
  ({ id, name: `Karte ${id}`, quantity: 1, updatedAt: 't0', ...more }) as CollectionRow;
/** What screens show. */
const rows = () => withChanges(queryClient.getQueryData(collectionQuery.queryKey)!.rows, unansweredChanges.get());

const fetchMock = vi.fn<typeof fetch>();
const answers = (result: Partial<ChangeResult>) =>
  fetchMock.mockResolvedValueOnce(Response.json({ changeId: 1, rows: [], removed: [], ...result }));
/** No connection, neither for the next change nor for its repetition. */
const isAway = () => {
  for (const _attempt of [1, 2]) fetchMock.mockRejectedValueOnce(new TypeError('Load failed'));
};

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  queryClient.setQueryData(collectionQuery.queryKey, {
    etag: '"a"',
    rows: [row(1), row(2), row(3)],
  });
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  queryClient.clear();
});

describe('answers of the server', () => {
  test('replace, remove and add rows; everything else stays the same object', () => {
    const untouched = rows()[0];
    applyChange({ changeId: 9, rows: [row(8), row(2, { quantity: 4 })], removed: [3] });
    expect(rows().map(({ id, quantity }) => [id, quantity])).toEqual([
      [1, 1],
      [2, 4],
      [8, 1],
    ]);
    expect(rows()[0]).toBe(untouched);
  });

  test('put a row that comes back where the server has it, so that equal cards do not change places later', () => {
    applyChange({ changeId: 9, rows: [], removed: [2] });
    applyChange({ changeId: 10, rows: [row(2)], removed: [] });
    expect(rows().map(({ id }) => id)).toEqual([1, 2, 3]);
  });

  test('make the next request fetch the collection again instead of trusting the old mark', () => {
    applyChange({ changeId: 9, rows: [], removed: [2] });
    expect(queryClient.getQueryData(collectionQuery.queryKey)).toMatchObject({ etag: null });
  });
});

describe('changing an entry', () => {
  test('is visible before the server has answered', async () => {
    answers({ rows: [row(1, { quantity: 5, updatedAt: 't1' })] });
    const change = changeEntry(1, { quantity: 5 });
    expect(rows()[0]!.quantity).toBe(5);
    await change;
    expect(rows()[0]!.updatedAt).toBe('t1');
  });

  test('reaches the server also when the page is closed right afterwards', async () => {
    answers({ rows: [row(1, { quantity: 5 })] });
    await changeEntry(1, { quantity: 5 });
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: 'PATCH', keepalive: true });
  });

  test('is taken back when the server refuses it', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ code: 'conflict', message: 'Zu spät.' }, { status: 409 }));
    await expect(changeEntry(1, { quantity: 5 })).rejects.toThrow('Zu spät.');
    expect(rows()[0]!.quantity).toBe(1);
  });

  test('that fails takes back only itself, not the one before it', async () => {
    answers({ rows: [row(1, { quantity: 2, updatedAt: 't1' })] });
    isAway();
    await Promise.allSettled([changeEntry(1, { quantity: 2 }), changeEntry(1, { quantity: 3 })]);
    expect(rows()[0]).toMatchObject({ quantity: 2, updatedAt: 't1' });
  });

  test('stays on screen until it is answered itself, whatever arrives before', async () => {
    const answer: ((result: ChangeResult) => void)[] = [];
    const server = fakeServer({ 'PATCH /api/entries/1': () => new Promise((resolve) => answer.push(resolve)) });
    const first = changeEntry(1, { quantity: 2 });
    const second = changeEntry(1, { quantity: 3 });
    await vi.waitUntil(() => server.sent('PATCH /api/entries/1').length === 1);
    answer[0]!({ changeId: 1, rows: [row(1, { quantity: 2, updatedAt: 't1' })], removed: [] });
    await first;
    expect(rows()[0]).toMatchObject({ quantity: 3, updatedAt: 't1' });
    // A refresh that has left the server before the second change.
    queryClient.setQueryData(collectionQuery.queryKey, {
      etag: '"b"',
      rows: [row(1, { quantity: 2, updatedAt: 't1' })],
    });
    expect(rows()[0]!.quantity).toBe(3);
    await vi.waitUntil(() => server.sent('PATCH /api/entries/1').length === 2);
    answer[1]!({ changeId: 2, rows: [row(1, { quantity: 3, updatedAt: 't2' })], removed: [] });
    await second;
    expect(rows()).toEqual([row(1, { quantity: 3, updatedAt: 't2' })]);
  });

  test('that fails does not hide another one that is still waiting', async () => {
    isAway();
    answers({ rows: [row(1, { note: 'Neu', updatedAt: 't1' })] });
    const failing = changeEntry(1, { quantity: 5 });
    const waiting = changeEntry(1, { note: 'Neu' });
    await expect(failing).rejects.toThrow();
    expect(rows()[0]).toMatchObject({ quantity: 1, note: 'Neu', updatedAt: 't0' });
    await waiting;
  });

  test('happens in order, each on top of the one before', async () => {
    answers({ rows: [row(1, { quantity: 2, updatedAt: 't1' })] });
    answers({ rows: [row(1, { quantity: 3, updatedAt: 't2' })] });
    await Promise.all([changeEntry(1, { quantity: 2 }), changeEntry(1, { quantity: 3 })]);
    const seen = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init!.body)).seen);
    expect(seen).toEqual(['t0', 't1']);
    expect(rows()[0]!.quantity).toBe(3);
  });

  test('never passes for one of what another device has saved since it was made', async () => {
    const server = fakeServer({ 'PATCH /api/entries/1': refusal(409, 'conflict', 'Zu spät.') });
    const quick = [changeEntry(1, { quantity: 2 }), changeEntry(1, { quantity: 3 })];
    // The refresh behind it brings a newer state.
    queryClient.setQueryData(collectionQuery.queryKey, {
      etag: null,
      rows: [row(1, { note: 'Vom Desktop', updatedAt: 'x1' })],
    });
    await Promise.allSettled([...quick, changeEntry(1, { note: 'Vom Telefon', seen: 't0' })]);
    expect(server.sent('PATCH /api/entries/1').map(({ body }) => body.seen)).toEqual(['t0', 't0', 't0']);
  });

  test('is not refused because of what this device itself has saved since it was made', async () => {
    answers({ rows: [row(1, { quantity: 2, updatedAt: 't1' })] });
    answers({ rows: [row(1, { quantity: 3, updatedAt: 't2' })] });
    answers({ rows: [row(1, { quantity: 3, note: 'Neu', updatedAt: 't3' })] });
    await Promise.all([changeEntry(1, { quantity: 2 }), changeEntry(1, { quantity: 3 })]);
    await changeEntry(1, { note: 'Neu', seen: 't0' });
    expect(JSON.parse(String(fetchMock.mock.calls[2]![1]!.body)).seen).toBe('t2');
  });

  test('of only some pieces waits for the server, because it creates a second entry', async () => {
    queryClient.setQueryData(collectionQuery.queryKey, {
      etag: null,
      rows: [row(1, { quantity: 4 })],
    });
    answers({ rows: [row(1, { quantity: 3 }), row(7, { condition: 'EX' })] });
    const change = changeEntry(1, { condition: 'EX', count: 1 });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.condition).toBeUndefined();
    await change;
    expect(rows()).toHaveLength(2);
  });
});

describe('after a refusal', () => {
  test.each([
    ['one entry', () => changeEntry(1, { quantity: 5 })],
    ['many entries', () => changeMany({ ids: [1, 2], patch: { location: null } })],
    ['deleting', () => removeEntries([1])],
  ])('the collection is fetched again before the message comes: %s', async (_name, change) => {
    const server = fakeServer({
      'GET /api/collection': { rows: [row(1, { quantity: 9, updatedAt: 'x1' })] },
      'PATCH /api/entries/1': refusal(409, 'conflict', 'Zu spät.'),
      'PATCH /api/entries': refusal(404, 'not-found', 'Zu spät.'),
      'POST /api/entries/remove': refusal(404, 'not-found', 'Zu spät.'),
    });
    onTestFinished(new QueryObserver(queryClient, collectionQuery).subscribe(() => {}));
    await expect(change()).rejects.toThrow('Zu spät.');
    expect(rows()).toEqual([row(1, { quantity: 9, updatedAt: 'x1' })]);
    await expect(changeEntry(1, { quantity: 10 })).rejects.toThrow();
    expect(server.sent('PATCH /api/entries/1').at(-1)!.body.seen).toBe('x1');
  });
});

describe('"Rückgängig"', () => {
  const UNDO = 'POST /api/changes/7/undo';
  const tap = (name: string) => act(async () => screen.getByRole('button', { name }).click());

  test('that finds no connection can be tried again as soon as there is one', async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const server = fakeServer({ [UNDO]: () => Promise.reject(new TypeError('Load failed')) });
    show(null);
    act(() => toastWithUndo('Karte 9 gelöscht', { changeId: 7, rows: [], removed: [9] }));
    await tap('Rückgängig');
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    server.on(UNDO, { changeId: 8, rows: [row(9)], removed: [] });
    await tap('Erneut versuchen');
    expect(rows().at(-1)!.id).toBe(9);
    // Below it may lie the same words about the change before.
    expect(screen.getByRole('status').textContent).toBe('Rückgängig gemacht');
  });

  test.each([
    ['has arrived after all counts as done', 'already-undone', 'Rückgängig gemacht'],
    ['the server refuses is not offered again', 'conflict', 'Zu spät.'],
  ])('that %s', async (_name, code, message) => {
    fakeServer({ [UNDO]: refusal(409, code, 'Zu spät.') });
    show(null);
    act(() => toastWithUndo('Karte 9 gelöscht', { changeId: 7, rows: [], removed: [9] }));
    await tap('Rückgängig');
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole('button')).toBe(null);
  });

  test.each([
    ['after deleting several cards', { rows: [], removed: [2, 3] }, 60],
    ['after deleting one', { rows: [], removed: [2] }, 7],
    ['after a change that made one entry out of several', { rows: [row(1)], removed: [2, 3] }, 7],
  ])('is offered %s for a while', (_name, result, seconds) => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    show(null);
    act(() => toastWithUndo('Erledigt', { changeId: 7, ...result }));
    act(() => vi.advanceTimersByTime((seconds - 1) * 1000));
    expect(screen.queryByRole('button')).toBeTruthy();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByRole('button')).toBe(null);
  });
});

describe('a refresh of the collection', () => {
  const refreshed = [row(1, { quantity: 5, updatedAt: 't1' }), row(4)];

  test('that a change has cut off is made up for as soon as the change is answered', async () => {
    let answer = (_: unknown) => {};
    const server = fakeServer({
      'GET /api/collection': () => new Promise(() => {}),
      'PATCH /api/entries/1': () => new Promise((resolve) => (answer = resolve)),
    });
    onTestFinished(new QueryObserver(queryClient, collectionQuery).subscribe(() => {}));
    void queryClient.invalidateQueries({ queryKey: collectionQuery.queryKey });
    await vi.waitUntil(() => server.sent('GET /api/collection').length === 1);
    server.on('GET /api/collection', { rows: refreshed });
    const change = changeEntry(1, { quantity: 5 });
    await vi.waitUntil(() => server.sent('PATCH /api/entries/1').length === 1);
    expect(server.sent('GET /api/collection')).toHaveLength(1);
    answer({ changeId: 1, rows: [refreshed[0]], removed: [] });
    await change;
    await vi.waitFor(() => expect(rows()).toEqual(refreshed));
  });

  test('is what the stand of the collection tells, not a change', async () => {
    queryClient.setQueryData(collectionQuery.queryKey, (old) => old, { updatedAt: 1000 });
    answers({ rows: [refreshed[0]!] });
    await changeEntry(1, { quantity: 5 });
    expect(queryClient.getQueryState(collectionQuery.queryKey)).toMatchObject({ dataUpdatedAt: 1000 });
  });
});

test('adding survives a lost connection without counting twice', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Load failed'));
  answers({ rows: [row(9)] });
  await addEntry({ printKey: 'pokemon/x/1' }, 'a');
  const [first, second] = fetchMock.mock.calls.map(([, init]) => init!.body);
  expect(second).toBe(first);
  expect(rows().at(-1)!.id).toBe(9);
});

test.each([
  ['changing', () => changeEntry(1, { quantity: 5 })],
  ['changing many', () => changeMany({ ids: [1, 2], patch: { location: 'Box' } })],
  ['removing', () => removeEntries([1])],
  ['undoing', () => undoChange(1)],
])('%s survives a lost connection as well, because the server knows the request again', async (_what, change) => {
  fetchMock.mockRejectedValueOnce(new TypeError('Load failed'));
  answers({ rows: [row(1, { note: 'vom Server' })] });
  await change();
  const [first, second] = fetchMock.mock.calls.map(([path, init]) => [path, init!.method, init!.body, init!.headers]);
  expect(second).toEqual(first);
  expect(second![3]).toHaveProperty('idempotency-key');
  expect(rows()[0]!.note).toBe('vom Server');
});
