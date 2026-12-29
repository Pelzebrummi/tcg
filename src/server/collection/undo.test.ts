import { afterEach, beforeEach, expect, test } from 'vitest';
import type { NewEntry } from '#shared/api.ts';
import { dayNumber } from '#shared/days.ts';
import type { HttpError } from '../http.ts';
import { GUEST, OWNER, type TestContext, testContext } from '../testing.ts';
import { undoChange } from './changes.ts';
import { addEntry, listCollection, patchEntries, patchEntry, removeEntries } from './service.ts';

const SPINARAK = 'pokemon/german/perfect-order/001';
const DECIDUEYE = 'pokemon/german/perfect-order/012';

let ctx: TestContext;
let time: number;
beforeEach(async () => {
  time = Date.parse('2026-12-29T12:00:00Z');
  ctx = await testContext({ now: () => new Date(time) });
});
afterEach(() => ctx.close());

let requests = 0;
const add = (input: Partial<NewEntry> = {}, photo: string | null = null) => {
  time += 1000;
  return addEntry(ctx, OWNER.id, { printKey: DECIDUEYE, requestId: `u${++requests}`, ...input }, photo);
};
const undo = (id: number) => {
  time += 1000;
  return undoChange(ctx, OWNER.id, id);
};
const seen = (id: number) => listCollection(ctx, OWNER.id).find((row) => row.id === id)!.updatedAt;
/** Every stored field of the living entries, and what the history has for them. */
const state = () => ({
  entries: ctx.db.prepare('SELECT * FROM main.entry WHERE removed_at IS NULL ORDER BY id').all(),
  days: ctx.db
    .prepare('SELECT d.* FROM main.entry_day d JOIN main.entry e ON e.id = d.entry_id WHERE e.removed_at IS NULL')
    .all(),
  rows: listCollection(ctx, OWNER.id),
});
const status = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return [(error as HttpError).status, (error as HttpError).message];
  }
  return null;
};

const changes: Record<string, () => number> = {
  'adding a new card': () => add({ printKey: SPINARAK }).changeId,
  'adding to an existing line': () => add({ quantity: 4 }, 'new.jpg').changeId,
  editing: () =>
    patchEntry(ctx, OWNER.id, 1, { quantity: 9, note: 'x', ownPrice: 5, printKey: SPINARAK, seen: seen(1) }).changeId,
  splitting: () => patchEntry(ctx, OWNER.id, 1, { count: 1, condition: 'PL', seen: seen(1) }).changeId,
  'splitting into an existing line': () =>
    patchEntry(ctx, OWNER.id, 1, { count: 1, condition: 'GD', seen: seen(1) }).changeId,
  merging: () => patchEntry(ctx, OWNER.id, 2, { condition: 'NM', note: null, seen: seen(2) }).changeId,
  'changing many': () => patchEntries(ctx, OWNER.id, { ids: [1, 2, 3], patch: { location: 'neu', paid: 3 } }).changeId,
  'changing many with a merge': () =>
    patchEntries(ctx, OWNER.id, { ids: [1, 2, 3], patch: { condition: 'NM', note: null } }).changeId,
  removing: () => removeEntries(ctx, OWNER.id, { ids: [1, 3] }).changeId,
};

test.each(Object.entries(changes))('undoes %s exactly, and undoes the undo', (_name, change) => {
  add({ quantity: 3 });
  add({ quantity: 2, condition: 'GD' }, 'photo.jpg');
  add({ quantity: 5, condition: 'EX', note: 'alt' });
  const before = state();
  const changeId = change();
  const after = state();
  expect(after).not.toEqual(before);

  const undone = undo(changeId);
  expect(state()).toEqual(before);
  // The answer brings a client that knew the changed state back to the old one.
  const client = new Map(after.rows.map((row) => [row.id, row]));
  for (const row of undone.rows) client.set(row.id, row);
  for (const id of undone.removed) client.delete(id);
  expect([...client.values()].sort((a, b) => a.id - b.id)).toEqual(before.rows);

  const redone = undo(undone.changeId);
  expect(state()).toEqual(after);
  undo(redone.changeId);
  expect(state()).toEqual(before);
});

test('goes back step by step', () => {
  const states = [state()];
  const ids: number[] = [];
  for (const quantity of [1, 2, 3]) {
    ids.push(add({ quantity }).changeId);
    states.push(state());
  }
  for (const id of ids.reverse()) {
    undo(id);
    states.pop();
    expect(state()).toEqual(states.at(-1));
  }
});

test('works once and only for the newest state', () => {
  const first = add();
  const second = add();
  const [code, message] = status(() => undo(first.changeId))!;
  expect([code, message]).toEqual([409, expect.stringContaining('inzwischen')]);
  undo(second.changeId);
  expect(status(() => undo(second.changeId))).toEqual([409, expect.stringContaining('bereits')]);
  expect(listCollection(ctx, OWNER.id)).toMatchObject([{ quantity: 1 }]);
});

test('refuses when the entry was removed since', () => {
  const { changeId, rows } = add();
  removeEntries(ctx, OWNER.id, { ids: [rows[0]!.id] });
  expect(status(() => undo(changeId))![0]).toBe(409);
});

test('changes of other entries do not matter', () => {
  const { changeId } = add();
  add({ printKey: SPINARAK });
  undo(changeId);
  expect(listCollection(ctx, OWNER.id)).toMatchObject([{ name: 'Webarak' }]);
});

test('foreign and unknown changes look the same', () => {
  const { changeId } = add();
  const foreign = status(() => undoChange(ctx, GUEST.id, changeId));
  expect(foreign![0]).toBe(404);
  expect(status(() => undoChange(ctx, GUEST.id, 999))).toEqual(foreign);
  expect(listCollection(ctx, OWNER.id)).toHaveLength(1);
});

test('a repeated request after an undo does not add the card again', () => {
  const { changeId, rows } = add({ requestId: 'tap' });
  undo(changeId);
  expect(add({ requestId: 'tap' })).toEqual({ changeId, rows: [], removed: [rows[0]!.id] });
});

test('days of a wrong card do not count as earlier values after a late undo', () => {
  const { rows } = add();
  const wrong = patchEntry(ctx, OWNER.id, rows[0]!.id, { printKey: SPINARAK, seen: rows[0]!.updatedAt });
  time += 8 * 86_400_000;
  undo(wrong.changeId);
  ctx.db.prepare('UPDATE main.entry_day SET value = 5 WHERE day < ?').run(dayNumber('2027-01-06'));
  expect(listCollection(ctx, OWNER.id)[0]).toMatchObject({ name: 'Silvarro ex', change7: null });
});
