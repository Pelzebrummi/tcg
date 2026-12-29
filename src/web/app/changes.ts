import type { BulkPatch, ChangeResult, EntryFields, EntryPatch, NewEntry } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { toast } from '../ui/Toaster.tsx';
import { api, messageOf } from './api.ts';
import { collectionQuery, queryClient } from './queries.ts';

/*
 * Every change of the collection goes through these functions. They keep the collection in memory current, so screens
 * only have to read it. All of them can be undone with the changeId of their result.
 */

const updateRows = (update: (rows: CollectionRow[]) => CollectionRow[]) => {
  // An older answer that is still on its way must not overwrite the change.
  void queryClient.cancelQueries({ queryKey: collectionQuery.queryKey });
  queryClient.setQueryData(collectionQuery.queryKey, (old) => old && { ...old, rows: update(old.rows), etag: null });
};

const rowOf = (id: number): CollectionRow | undefined =>
  queryClient.getQueryData(collectionQuery.queryKey)?.rows.find((row) => row.id === id);

/** Takes over the rows the server sent back. */
export const applyChange = (result: ChangeResult): ChangeResult => {
  const changed = new Map(result.rows.map((row) => [row.id, row]));
  const removed = new Set(result.removed);
  updateRows((rows) => {
    const known = rows
      .filter((row) => !removed.has(row.id))
      .map((row) => {
        const next = changed.get(row.id);
        changed.delete(row.id);
        return next ?? row;
      });
    return [...changed.values(), ...known];
  });
  // Number of owned copies and the value history have changed as well.
  for (const key of ['print', 'search', 'sets', 'history']) void queryClient.invalidateQueries({ queryKey: [key] });
  return result;
};

/** Adding may be repeated after a lost connection, because the request id makes sure it counts once. */
export const addEntry = async (entry: NewEntry): Promise<ChangeResult> =>
  applyChange(await api.post<ChangeResult>('/api/entries', entry, { repeatable: true }));

export const changeMany = async (change: BulkPatch): Promise<ChangeResult> =>
  applyChange(await api.patch<ChangeResult>('/api/entries', change, { timeout: 60_000 }));

export const removeEntries = async (ids: number[]): Promise<ChangeResult> =>
  applyChange(await api.post<ChangeResult>('/api/entries/remove', { ids }, { timeout: 60_000 }));

export const undoChange = async (changeId: number): Promise<ChangeResult> =>
  applyChange(await api.post<ChangeResult>(`/api/changes/${changeId}/undo`));

/** Takes several changes back, the newest first. */
export const undoChanges = async (changes: readonly ChangeResult[]): Promise<void> => {
  for (const { changeId } of changes.toReversed()) await undoChange(changeId);
};

/** Says what happened and offers to take it back. Several results belong to one action that was done in parts. */
export const toastWithUndo = (text: string, ...results: ChangeResult[]): void =>
  toast(text, {
    action: {
      label: 'Rückgängig',
      run: () => undoChanges(results).catch((error: unknown) => toast(messageOf(error), { kind: 'error' })),
    },
  });

const queues = new Map<number, Promise<unknown>>();

/** The part of a patch that can be shown before the server has answered. Prices and labels come with the answer. */
const visible = ({ quantity, condition, grader, grade, location, note, paid, paidOn }: Partial<EntryFields>) =>
  Object.fromEntries(
    Object.entries({ quantity, condition, grader, grade, location, note, paid, paidOn }).filter(
      ([, value]) => value !== undefined,
    ),
  );

/**
 * Changes one entry. The change is visible at once and is taken back if the server refuses it. Several changes of the
 * same entry are sent one after the other.
 */
export const changeEntry = (id: number, patch: Omit<EntryPatch, 'seen'>): Promise<ChangeResult> => {
  const before = rowOf(id);
  const whole = patch.count === undefined || patch.count === before?.quantity;
  if (whole) updateRows((rows) => rows.map((row) => (row.id === id ? { ...row, ...visible(patch) } : row)));

  const run = async () => {
    try {
      const body: EntryPatch = { ...patch, seen: rowOf(id)?.updatedAt ?? before?.updatedAt ?? '' };
      return applyChange(await api.patch<ChangeResult>(`/api/entries/${id}`, body, { keepalive: true }));
    } catch (error) {
      if (before && whole) updateRows((rows) => rows.map((row) => (row.id === id ? before : row)));
      throw error;
    }
  };
  const result = (queues.get(id) ?? Promise.resolve()).then(run, run);
  queues.set(id, result);
  const done = () => {
    if (queues.get(id) === result) queues.delete(id);
  };
  result.then(done, done);
  return result;
};

/** A new id for NewEntry.requestId. Also works over plain HTTP, where crypto.randomUUID does not exist. */
export const newRequestId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
