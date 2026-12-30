import type { CollectionRow } from '#shared/card.ts';
import { createStore } from './store.ts';

/*
 * Changes of entries the server has not answered yet. Screens show them on top of what it has said last. So neither an
 * older answer nor a refresh can hide them, and a change that fails only has to be forgotten.
 */

type Change = Partial<CollectionRow>;
type Changes = ReadonlyMap<number, readonly Change[]>;

/** By entry, the oldest change first. */
export const unansweredChanges = createStore<Changes>(new Map());

const changesOf = (id: number): readonly Change[] => unansweredChanges.get().get(id) ?? [];
const keep = (id: number, changes: readonly Change[]): void => {
  const next = new Map(unansweredChanges.get());
  if (changes.length > 0) next.set(id, changes);
  else next.delete(id);
  unansweredChanges.set(next);
};

/** Shows a change until the function it returns is called. */
export const showChange = (id: number, change: Change): (() => void) => {
  keep(id, [...changesOf(id), change]);
  return () =>
    keep(
      id,
      changesOf(id).filter((other) => other !== change),
    );
};

let latest: { rows: CollectionRow[]; changes: Changes; result: CollectionRow[] } | undefined;

/** The entries with these changes. Everybody who asks gets the same rows, so that nobody calculates twice. */
export const withChanges = (rows: CollectionRow[], changes: Changes): CollectionRow[] => {
  if (changes.size === 0) return rows;
  if (latest?.rows !== rows || latest.changes !== changes) {
    const result = rows.map((row): CollectionRow => {
      const own = changes.get(row.id);
      return own ? Object.assign({}, row, ...own) : row;
    });
    latest = { rows, changes, result };
  }
  return latest.result;
};
