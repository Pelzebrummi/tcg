import { expect, test } from 'vitest';
import { changeMany, removeEntries } from '../../app/changes.ts';
import { type Call, fakeServer, refusal, setCollection } from '../../testing.tsx';
import { inParts } from './bulk.ts';

const ids = Array.from({ length: 5001 }, (_, at) => at + 1);

test('more entries than the server takes at once go in several parts', async () => {
  let changeId = 0;
  const server = fakeServer({ 'PATCH /api/entries': () => ({ changeId: ++changeId, rows: [], removed: [] }) });
  setCollection([]);
  const results = await inParts(ids, (part) => changeMany({ ids: part, patch: { location: 'Ordner 1' } }));
  expect(server.sent('PATCH /api/entries').map(({ body }) => body.ids.length)).toEqual([5000, 1]);
  expect(results.map((result) => result.changeId)).toEqual([1, 2]);
});

test('an entry that has become part of another one is not changed again', async () => {
  const server = fakeServer({ 'PATCH /api/entries': { changeId: 1, rows: [], removed: [5001] } });
  setCollection([]);
  await inParts(ids, (part) => changeMany({ ids: part, patch: { location: null } }));
  expect(server.sent('PATCH /api/entries')).toHaveLength(1);
});

test('when a part fails, the parts before it are taken back', async () => {
  const server = fakeServer({
    'POST /api/entries/remove': ({ body }: Call) =>
      body.ids.length === 5000
        ? { changeId: 7, rows: [], removed: body.ids }
        : refusal(500, 'internal', 'Speichern nicht möglich.'),
    'POST /api/changes/7/undo': { changeId: 8, rows: [], removed: [] },
  });
  setCollection([]);
  await expect(inParts(ids, removeEntries)).rejects.toThrow('Speichern nicht möglich.');
  expect(server.sent('POST /api/changes/7/undo')).toHaveLength(1);
});
