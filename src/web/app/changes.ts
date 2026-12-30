import type { BulkPatch, ChangeResult, EntryFields, EntryPatch, NewEntry } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { toast } from '../ui/Toaster.tsx';
import { ApiFailure, api, isRefused, messageOf } from './api.ts';
import { collectionQuery, isDerived, queryClient } from './queries.ts';
import { showChange, unansweredChanges, withChanges } from './unanswered.ts';

/*
 * Every change of the collection goes through these functions. They keep the collection in memory current, so screens
 * only have to read it. All of them can be undone with the changeId of their result.
 */

const { queryKey } = collectionQuery;

/** Changes that wait for their answer, by entry. */
const queues = new Map<number, Promise<unknown>>();
/** A change has cut off a refresh of the collection. */
let isOwed = false;

const refresh = (): Promise<void> => {
  isOwed = false;
  return queryClient.invalidateQueries({ queryKey });
};

/** Makes up for the refresh as soon as all changes are answered. */
const catchUp = () => {
  if (isOwed && queues.size === 0) void refresh();
};

/** The entry as the server has said last, without what still waits for its answer. */
export const storedRowOf = (id: number): CollectionRow | undefined =>
  queryClient.getQueryData(queryKey)?.rows.find((row) => row.id === id);

/** The entry as screens show it. */
export const rowOf = (id: number): CollectionRow | undefined =>
  withChanges(queryClient.getQueryData(queryKey)?.rows ?? [], unansweredChanges.get()).find((row) => row.id === id);

/** Everything in the order of the server, or equal cards would change places with the next refresh. */
const replaced = (rows: readonly CollectionRow[], { rows: changed, removed }: ChangeResult): CollectionRow[] => {
  const next = new Map(changed.map((row) => [row.id, row]));
  const gone = new Set(removed);
  const known = rows
    .filter((row) => !gone.has(row.id))
    .map((row) => {
      const now = next.get(row.id);
      next.delete(row.id);
      return now ?? row;
    });
  return [...known, ...next.values()].sort((a, b) => a.id - b.id);
};

/** Takes over the rows the server sent back. */
export const applyChange = (result: ChangeResult): ChangeResult => {
  const state = queryClient.getQueryState(queryKey);
  // An older answer that is still on its way must not overwrite this one.
  isOwed ||= state?.fetchStatus === 'fetching';
  void queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData(
    queryKey,
    (old) => old && { ...old, rows: replaced(old.rows, result), etag: null },
    // All other entries are as old as before.
    { updatedAt: state?.dataUpdatedAt },
  );
  void queryClient.invalidateQueries({ predicate: isDerived });
  catchUp();
  return result;
};

/**
 * Takes over the answer to a change that `forget` no longer has to show then. What the server refuses, it knows better:
 * the next attempt must see that.
 */
const settle = async (request: Promise<ChangeResult>, forget = () => {}): Promise<ChangeResult> => {
  try {
    const result = applyChange(await request);
    forget();
    return result;
  } catch (error) {
    forget();
    if (isRefused(error)) await refresh();
    throw error;
  }
};

/** Entries that are being deleted. */
const leaving = new Set<number>();
/** Entries this device has ever deleted, or tried to. */
const deleted = new Set<number>();
/** The answer to a change may arrive after that to a deletion. It must not bring the entry back. */
const withoutDeleted = (result: ChangeResult): ChangeResult => ({
  ...result,
  rows: result.rows.filter(({ id }) => !deleted.has(id) || storedRowOf(id) !== undefined),
});

export const changeMany = (change: BulkPatch, requestId?: string): Promise<ChangeResult> => {
  const options = { timeout: 60_000, repeatable: true, requestId };
  return settle(api.patch<ChangeResult>('/api/entries', change, options).then(withoutDeleted));
};

/** Whether there is anything to change about an entry: it is neither gone nor about to be. */
export const isStaying = (id: number): boolean => !leaving.has(id) && rowOf(id) !== undefined;
/** Whether it was deleted here. Then nobody wants to hear any more what has become of its number. */
export const isDeleted = (id: number): boolean => deleted.has(id) && !isStaying(id);

export const removeEntries = (ids: number[]): Promise<ChangeResult> => {
  for (const id of ids) {
    leaving.add(id);
    deleted.add(id);
  }
  return settle(api.post('/api/entries/remove', { ids }, { timeout: 60_000, repeatable: true }), () => {
    for (const id of ids) leaving.delete(id);
  });
};

/** Takes a change back. That it already is says that an earlier attempt has arrived, and only the answer got lost. */
export const undoChange = async (changeId: number): Promise<void> => {
  try {
    await settle(api.post(`/api/changes/${changeId}/undo`, undefined, { repeatable: true }));
  } catch (error) {
    if (!(error instanceof ApiFailure && error.code === 'already-undone')) throw error;
  }
};

/** The change before may have the same words, and its message lies below this one. */
export const UNDONE = 'Rückgängig gemacht';

/** Takes several changes back, the newest first. */
export const undoChanges = async (changes: readonly ChangeResult[]): Promise<void> => {
  for (const { changeId } of changes.toReversed()) await undoChange(changeId);
};

const takeBack = (changes: readonly ChangeResult[]): Promise<void> =>
  undoChanges(changes).then(
    () => toast(UNDONE),
    (error: unknown) =>
      toast(messageOf(error), {
        kind: 'error',
        ...(!isRefused(error) && { action: { label: 'Erneut versuchen', run: () => takeBack(changes) } }),
      }),
  );

/** Says what happened and offers to take it back. Several results belong to one action that was done in parts. */
export const toastWithUndo = (text: string, ...results: ChangeResult[]): void =>
  toast(text, {
    action: { label: 'Rückgängig', run: () => takeBack(results) },
    // Whoever has deleted many cards by mistake does not always notice at once.
    stays: results.some(({ rows, removed }) => rows.length === 0 && removed.length > 1),
  });

/** The part of a patch that can be shown before the server has answered. Prices and labels come with the answer. */
const visible = ({ quantity, condition, grader, grade, location, note, paid, paidOn }: Partial<EntryFields>) =>
  Object.fromEntries(
    Object.entries({ quantity, condition, grader, grade, location, note, paid, paidOn }).filter(
      ([, value]) => value !== undefined,
    ),
  );

/** The marks (updatedAt) an entry has got from this device, each directly after the one before. */
const trails = new Map<number, string[]>();

/**
 * The mark for the server, which refuses the change when somebody else has saved the entry since. `shown` is the one
 * of the row the change was made on. It may only be replaced by a later one of this device itself.
 */
const seenBy = (id: number, shown: string): string => {
  const trail = trails.get(id) ?? [];
  const latest = rowOf(id)?.updatedAt;
  return latest !== undefined && trail.at(-1) === latest && trail.includes(shown) ? latest : shown;
};

export interface EntryChange extends Omit<EntryPatch, 'seen'> {
  /** updatedAt of the row on screen, for a form that keeps what it started with. */
  seen?: string;
}

/**
 * Changes one entry. The change is visible at once, and no longer if it fails. Several changes of the same entry are
 * sent one after the other.
 */
export const changeEntry = (id: number, { seen, ...patch }: EntryChange, requestId?: string): Promise<ChangeResult> => {
  const before = rowOf(id);
  const shown = seen ?? before?.updatedAt ?? '';
  // What becomes of an entry when only some of its pieces change, the server decides.
  const isWhole = patch.count === undefined || patch.count === before?.quantity;
  const forget = isWhole ? showChange(id, visible(patch)) : undefined;

  const run = async () => {
    if (isDeleted(id)) {
      // While this one had to wait.
      forget?.();
      throw new ApiFailure(404, 'not-found', 'Der Eintrag ist nicht mehr in deiner Sammlung.');
    }
    const body: EntryPatch = { ...patch, seen: seenBy(id, shown) };
    const options = { keepalive: true, repeatable: true, requestId };
    const request = api.patch<ChangeResult>(`/api/entries/${id}`, body, options);
    const result = await settle(request.then(withoutDeleted), forget);
    const latest = rowOf(id)?.updatedAt;
    const trail = trails.get(id);
    if (latest) trails.set(id, [...(trail?.at(-1) === body.seen ? trail : [body.seen]), latest]);
    return result;
  };
  const result = (queues.get(id) ?? Promise.resolve()).then(run, run);
  queues.set(id, result);
  const done = () => {
    if (queues.get(id) === result) queues.delete(id);
    catchUp();
  };
  result.then(done, done);
  return result;
};

/** Forms add a card with addCard in attempts.ts. */
export const addEntry = (card: Omit<NewEntry, 'requestId'>, requestId: string): Promise<ChangeResult> =>
  settle(api.post('/api/entries', { ...card, requestId }, { repeatable: true }));
