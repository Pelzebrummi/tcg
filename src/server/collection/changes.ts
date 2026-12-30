import type { ChangeResult } from '#shared/api.ts';
import { type Day, dayNumber, dayOf } from '#shared/days.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { conflict, HttpError, notFound } from '../http.ts';
import { getSettings } from '../settings/service.ts';
import {
  anyEntries,
  type EntryDraft,
  type EntryRow,
  entryWriter,
  followMoves,
  insertEntry,
  livingEntries,
  twinFinder,
  writeTransaction,
} from './entries.ts';
import { listEntries } from './rows.ts';
import { completeDay, writeDay } from './snapshot.ts';
import { valueEntries, withPast } from './value.ts';

/** The entry pieces come from, the one they go to, and how many. */
type Move = [from: number | null, to: number | null, quantity: number];

/** The tools with which a change alters entries. Everything done with them is recorded and can be undone. */
export interface Edit {
  /** Living entries; fails when one of them is missing. */
  get(ids: readonly number[]): EntryRow[];
  /** Another living line for exactly the same cards. */
  twin(line: EntryDraft, exceptId?: number): EntryRow | undefined;
  insert(line: EntryDraft): EntryRow;
  update(entry: EntryRow, change: Partial<EntryDraft>): EntryRow;
  remove(entry: EntryRow): void;
  /** Notes that so many pieces of one entry are in another one now, so that they do not count as gone and come. */
  moved(...move: Move): void;
  /** Puts a row back exactly as it was. */
  restore(current: EntryRow, earlier: EntryRow): void;
}

interface ChangeRow {
  id: number;
  request_id: string | null;
  rows_before: string;
  rows_after: string;
  created_at: string;
  undone_at: string | null;
}

/**
 * Time of a change, later than every change before it. updated_at tells the versions of an entry apart, so two
 * changes within a millisecond or a clock that was set back must not produce the same one twice.
 */
const nextStamp = (db: Db, now: Date): string => {
  const last = db.prepare('SELECT created_at FROM main.change ORDER BY id DESC LIMIT 1').pluck().get();
  const earliest = typeof last === 'string' ? Date.parse(last) + 1 : 0;
  return new Date(Math.max(now.getTime(), earliest)).toISOString();
};

/** Tells the client the current state of all entries a change has touched. */
const resultOf = (ctx: AppContext, userId: number, changeId: number, ids: readonly number[]): ChangeResult => {
  const rows = listEntries(ctx, userId, ids);
  const living = new Set(rows.map((row) => row.id));
  return { changeId, rows, removed: ids.filter((id) => !living.has(id)) };
};

const piecesIn = (row: EntryRow): number => (row.removed_at === null ? row.quantity : 0);

/**
 * Where all pieces of a change went. What came from no other entry is new, and what went to no other one has left.
 * That comes first, as in the change itself: entries are joined last, with the quantity they have then.
 */
const allMoves = (before: readonly EntryRow[], after: readonly EntryRow[], moves: readonly Move[]): Move[] => {
  const difference = new Map(after.map((row) => [row.id, piecesIn(row)]));
  const add = (id: number | null, count: number) => id !== null && difference.set(id, difference.get(id)! + count);
  for (const row of before) add(row.id, -piecesIn(row));
  for (const [from, to, quantity] of moves) {
    add(from, quantity);
    add(to, -quantity);
  }
  const others = [...difference].flatMap(([id, count]): Move[] =>
    count === 0 ? [] : [count > 0 ? [null, id, count] : [id, null, -count]],
  );
  return [...others, ...moves];
};

const idsOf = (rows: string): number[] => (JSON.parse(rows) as EntryRow[]).map((row) => row.id);

/**
 * Runs one change of the collection: all of it or nothing, with the rows before and after it in the log and today's
 * history up to date. A request that was already carried out is only answered again.
 */
export const runChange = (
  ctx: AppContext,
  userId: number,
  kind: 'add' | 'edit' | 'bulk' | 'remove' | 'undo',
  work: (edit: Edit, today: Day) => void,
  requestId: string | null = null,
  undoes: number | null = null,
): ChangeResult =>
  writeTransaction(ctx.db, () => {
    const { db } = ctx;
    if (requestId !== null) {
      const done = db
        .prepare('SELECT id, rows_after FROM main.change WHERE user_id = ? AND request_id = ?')
        .get(userId, requestId) as Pick<ChangeRow, 'id' | 'rows_after'> | undefined;
      if (done) return resultOf(ctx, userId, done.id, idsOf(done.rows_after));
    }
    const now = ctx.now();
    const today = dayOf(now);
    const stamp = nextStamp(db, now);
    followMoves(db, userId);
    completeDay(db, userId, today);

    const touched = new Set<number>();
    const before: EntryRow[] = [];
    const write = entryWriter(db);
    const moves: Move[] = [];
    const store = (current: EntryRow, next: EntryRow) => {
      if (!touched.has(current.id)) before.push(current);
      touched.add(current.id);
      write(next);
      return next;
    };
    work(
      {
        get: (ids) => {
          const unique = [...new Set(ids)];
          const entries = livingEntries(db, userId, unique);
          if (entries.length < unique.length) throw notFound('Der Eintrag ist nicht mehr in deiner Sammlung.');
          return entries;
        },
        twin: twinFinder(db, userId),
        insert: (line) => {
          const entry = insertEntry(db, { ...line, user_id: userId, updated_at: stamp, removed_at: null });
          touched.add(entry.id);
          return entry;
        },
        update: (entry, change) => store(entry, { ...entry, ...change, updated_at: stamp }),
        remove: (entry) => void store(entry, { ...entry, updated_at: stamp, removed_at: stamp }),
        moved: (...move) => void moves.push(move),
        restore: (current, earlier) => void store(current, { ...current, ...earlier }),
      },
      today,
    );

    const ids = [...touched].sort((a, b) => a - b);
    db.prepare('DELETE FROM main.entry_day WHERE day = ? AND entry_id IN (SELECT value FROM json_each(?))').run(
      dayNumber(today),
      JSON.stringify(ids),
    );
    const { factors } = getSettings(db, userId);
    writeDay(db, userId, valueEntries(db, livingEntries(db, userId, ids), factors, today), today);

    const after = anyEntries(db, userId, ids);
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO main.change (user_id, kind, request_id, rows_before, rows_after, created_at, undoes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(userId, kind, requestId, JSON.stringify(before), JSON.stringify(after), stamp, undoes);
    const putMove = db.prepare(
      'INSERT INTO main.entry_move (change_id, from_id, to_id, quantity, day) VALUES (?, ?, ?, ?, ?)',
    );
    for (const move of allMoves(before, after, moves)) putMove.run(lastInsertRowid, ...move, dayNumber(today));
    return resultOf(ctx, userId, Number(lastInsertRowid), ids);
  });

/**
 * A card added from a photo has the request id scan-<id of the photo>, see scan/service.ts. When it is taken back, the
 * photo waits for a confirmation again, and the next one must not count as a repetition of this one.
 */
const reopenScan = (db: Db, userId: number, change: ChangeRow): void => {
  const scan = change.request_id?.match(/^scan-(.+)$/)?.[1];
  if (!scan) return;
  db.prepare('UPDATE main.scan SET closed_at = NULL WHERE id = ? AND user_id = ?').run(scan, userId);
  db.prepare('UPDATE main.change SET request_id = NULL WHERE id = ?').run(change.id);
};

/** Puts all entries of a change back into the state before it. Is itself a change that can be undone. */
export const undoChange = (
  ctx: AppContext,
  userId: number,
  changeId: number,
  requestId: string | null = null,
): ChangeResult => {
  const undo = (edit: Edit) => {
    const change = ctx.db.prepare('SELECT * FROM main.change WHERE id = ? AND user_id = ?').get(changeId, userId) as
      | ChangeRow
      | undefined;
    if (!change) throw notFound('Diese Änderung gibt es nicht.');
    // A code of its own: whoever asks again because an answer got lost takes this one for a yes.
    if (change.undone_at !== null)
      throw new HttpError(409, 'already-undone', 'Diese Änderung wurde bereits rückgängig gemacht.');

    const after = JSON.parse(change.rows_after) as EntryRow[];
    const earlier = new Map((JSON.parse(change.rows_before) as EntryRow[]).map((row) => [row.id, row]));
    const current = new Map(
      anyEntries(
        ctx.db,
        userId,
        after.map((row) => row.id),
      ).map((row) => [row.id, row]),
    );
    if (after.some((row) => current.get(row.id)?.updated_at !== row.updated_at))
      throw conflict('Der Eintrag wurde inzwischen geändert. Deshalb lässt sich das nicht mehr rückgängig machen.');

    for (const row of current.values()) {
      const old = earlier.get(row.id);
      if (old) edit.restore(row, { ...old, facts: withPast(old.facts, row.facts) });
      else edit.remove(row);
    }
    // Every piece goes back the way it came.
    const moves = ctx.db.prepare(
      'SELECT to_id, from_id, quantity FROM main.entry_move WHERE change_id = ? ORDER BY id DESC',
    );
    for (const move of moves.raw().all(changeId) as Move[]) edit.moved(...move);
    ctx.db.prepare('UPDATE main.change SET undone_at = ? WHERE id = ?').run(ctx.now().toISOString(), changeId);
    reopenScan(ctx.db, userId, change);
  };
  return runChange(ctx, userId, 'undo', undo, requestId, changeId);
};
