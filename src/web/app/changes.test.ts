import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ChangeResult } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { addEntry, applyChange, changeEntry, newRequestId } from './changes.ts';
import { collectionQuery, queryClient } from './queries.ts';

const row = (id: number, more: Partial<CollectionRow> = {}) =>
  ({ id, name: `Karte ${id}`, quantity: 1, updatedAt: 't0', ...more }) as CollectionRow;
const rows = () => queryClient.getQueryData(collectionQuery.queryKey)!.rows;

const fetchMock = vi.fn<typeof fetch>();
const answers = (result: Partial<ChangeResult>) =>
  fetchMock.mockResolvedValueOnce(Response.json({ changeId: 1, rows: [], removed: [], ...result }));

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  queryClient.setQueryData(collectionQuery.queryKey, {
    day: '2026-12-29',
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
    const untouched = rows()[2];
    applyChange({ changeId: 9, rows: [row(1, { quantity: 4 }), row(8)], removed: [2] });
    expect(rows().map(({ id, quantity }) => [id, quantity])).toEqual([
      [8, 1],
      [1, 4],
      [3, 1],
    ]);
    expect(rows()[2]).toBe(untouched);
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

  test('happens in order, each on top of the one before', async () => {
    answers({ rows: [row(1, { quantity: 2, updatedAt: 't1' })] });
    answers({ rows: [row(1, { quantity: 3, updatedAt: 't2' })] });
    await Promise.all([changeEntry(1, { quantity: 2 }), changeEntry(1, { quantity: 3 })]);
    const seen = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init!.body)).seen);
    expect(seen).toEqual(['t0', 't1']);
    expect(rows()[0]!.quantity).toBe(3);
  });

  test('of only some pieces waits for the server, because it creates a second entry', async () => {
    queryClient.setQueryData(collectionQuery.queryKey, {
      day: '2026-12-29',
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

test('adding survives a lost connection without counting twice', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Load failed'));
  answers({ rows: [row(9)] });
  const requestId = newRequestId();
  await addEntry({ printKey: 'pokemon/x/1', requestId });
  const ids = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init!.body)).requestId);
  expect(ids).toEqual([requestId, requestId]);
  expect(rows()[0]!.id).toBe(9);
});

test('request ids differ', () => {
  expect(newRequestId()).toMatch(/^[0-9a-f]{32}$/);
  expect(newRequestId()).not.toBe(newRequestId());
});
