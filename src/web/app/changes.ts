import type { BulkPatch, ChangeResult, EntryFields, EntryPatch, NewEntry } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { toast } from '../ui/Toaster.tsx';
import { ApiFailure, api, isRefused, messageOf, newRequestId } from './api.ts';
import { collectionQuery, queryClient } from './queries.ts';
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

/** The entry as screens show it. */
export const rowOf = (id: number): CollectionRow | undefined =>
  withChanges(queryClient.getQueryData(queryKey)?.rows ?? [], unansweredChanges.get()).find((row) => row.id === id);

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
  return [...next.values(), ...known];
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
  // Number of owned copies and the value history have changed as well.
  for (const key of ['print', 'search', 'sets', 'history']) void queryClient.invalidateQueries({ queryKey: [key] });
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

export const changeMany = (change: BulkPatch): Promise<ChangeResult> =>
  settle(api.patch('/api/entries', change, { timeout: 60_000, repeatable: true }));

/** Entries that are being deleted. */
const leaving = new Set<number>();
/** Whether there is anything to change about an entry: it is neither gone nor about to be. */
export const isStaying = (id: number): boolean => !leaving.has(id) && rowOf(id) !== undefined;

export const removeEntries = (ids: number[]): Promise<ChangeResult> => {
  for (const id of ids) leaving.add(id);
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

/** Takes several changes back, the newest first. */
export const undoChanges = async (changes: readonly ChangeResult[]): Promise<void> => {
  for (const { changeId } of changes.toReversed()) await undoChange(changeId);
};

const takeBack = (changes: readonly ChangeResult[]): Promise<void> =>
  undoChanges(changes).catch((error: unknown) =>
    toast(messageOf(error), {
      kind: 'error',
      ...(!isRefused(error) && { action: { label: 'Erneut versuchen', run: () => takeBack(changes) } }),
    }),
  );

/** Says what happened and offers to take it back. Several results belong to one action that was done in parts. */
export const toastWithUndo = (text: string, ...results: ChangeResult[]): void =>
  toast(text, { action: { label: 'Rückgängig', run: () => takeBack(results) } });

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
export const changeEntry = (id: number, { seen, ...patch }: EntryChange): Promise<ChangeResult> => {
  const before = rowOf(id);
  const shown = seen ?? before?.updatedAt ?? '';
  // What becomes of an entry when only some of its pieces change, the server decides.
  const isWhole = patch.count === undefined || patch.count === before?.quantity;
  const forget = isWhole ? showChange(id, visible(patch)) : undefined;

  const run = async () => {
    const body: EntryPatch = { ...patch, seen: seenBy(id, shown) };
    const request = api.patch<ChangeResult>(`/api/entries/${id}`, body, { keepalive: true, repeatable: true });
    const result = await settle(request, forget);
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

/**
 * For a form that adds a card: `const [add] = useState(createAdder)`. However often it is sent, the card counts once.
 *
 * When an answer gets lost, nobody knows whether the card was added. What was sent is therefore kept and sent again
 * exactly like that, which the server counts only once. If the form says something else by then, this first card is
 * taken back, and what the form says now goes out as a request of its own.
 */
export const createAdder = (): ((card: Omit<NewEntry, 'requestId'>) => Promise<ChangeResult>) => {
  let sent: NewEntry | null = null;
  const send = (entry: NewEntry) => settle(api.post('/api/entries', entry, { repeatable: true }));
  return async (card) => {
    try {
      if (sent && JSON.stringify(sent) !== JSON.stringify({ ...card, requestId: sent.requestId })) {
        const { changeId } = await send(sent);
        await undoChange(changeId);
        sent = null;
      }
      sent ??= { ...card, requestId: newRequestId() };
      return await send(sent);
    } catch (error) {
      if (isRefused(error)) sent = null;
      throw error;
    }
  };
};
