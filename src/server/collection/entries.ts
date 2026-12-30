import type { Condition } from '#shared/conditions.ts';
import type { Day } from '#shared/days.ts';
import type { Cents } from '#shared/money.ts';
import type { Db } from '../db/open.ts';

/** A row of the table `entry`. */
export interface EntryRow {
  id: number;
  user_id: number;
  game: string;
  print_key: string;
  variant_key: string;
  lang: string;
  condition: Condition;
  grader: string | null;
  grade: string | null;
  quantity: number;
  location: string | null;
  note: string | null;
  paid: Cents | null;
  paid_on: Day | null;
  own_price: Cents | null;
  own_price_day: Day | null;
  photo: string | null;
  facts: string;
  added_at: string;
  updated_at: string;
  removed_at: string | null;
}

/** Everything of an entry that is not assigned when it is stored. */
export type EntryDraft = Omit<EntryRow, 'id' | 'user_id' | 'updated_at' | 'removed_at'>;

const COLUMNS = [
  'game',
  'print_key',
  'variant_key',
  'lang',
  'condition',
  'grader',
  'grade',
  'quantity',
  'location',
  'note',
  'paid',
  'paid_on',
  'own_price',
  'own_price_day',
  'photo',
  'facts',
  'added_at',
  'updated_at',
  'removed_at',
] as const satisfies (keyof EntryRow)[];

/**
 * Runs `work` in one transaction that holds the write lock from the start. BEGIN IMMEDIATE would also lock the
 * attached catalogue, so that every change of the collection had to wait for a running import. Writing nothing to
 * a table of `main` first locks only app.db.
 */
export const writeTransaction = <T>(db: Db, work: () => T): T => {
  const lock = db.prepare('DELETE FROM main.entry WHERE 0');
  return db.transaction(() => {
    lock.run();
    return work();
  })();
};

/** Living entries of a user, all or only the given ones. Ids of other users are left out. */
export const livingEntries = (db: Db, userId: number, ids?: readonly number[]): EntryRow[] =>
  ids
    ? (db
        .prepare(
          `SELECT * FROM main.entry WHERE user_id = ? AND removed_at IS NULL
           AND id IN (SELECT value FROM json_each(?)) ORDER BY id`,
        )
        .all(userId, JSON.stringify(ids)) as EntryRow[])
    : (db
        .prepare('SELECT * FROM main.entry WHERE user_id = ? AND removed_at IS NULL ORDER BY id')
        .all(userId) as EntryRow[]);

/** The given entries of a user, removed ones included. */
export const anyEntries = (db: Db, userId: number, ids: readonly number[]): EntryRow[] =>
  db
    .prepare('SELECT * FROM main.entry WHERE user_id = ? AND id IN (SELECT value FROM json_each(?)) ORDER BY id')
    .all(userId, JSON.stringify(ids)) as EntryRow[];

export const insertEntry = (db: Db, row: Omit<EntryRow, 'id'>): EntryRow => {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO main.entry (user_id, ${COLUMNS.join(', ')}) VALUES (:user_id, ${COLUMNS.map((c) => `:${c}`).join(', ')})`,
    )
    .run(row);
  return { ...row, id: Number(lastInsertRowid) };
};

/** Returns a function that stores the complete row, for many rows in a row. */
export const entryWriter = (db: Db): ((row: EntryRow) => void) => {
  const update = db.prepare(
    `UPDATE main.entry SET ${COLUMNS.map((c) => `${c} = :${c}`).join(', ')} WHERE id = :id AND user_id = :user_id`,
  );
  return (row) => void update.run(row);
};

/**
 * Finds another living line for exactly the same cards. The plus keeps SQLite from walking through the whole
 * collection of the user instead of the few entries of this print.
 */
export const twinFinder = (db: Db, userId: number): ((line: EntryDraft, exceptId?: number) => EntryRow | undefined) => {
  const find = db.prepare(
    `SELECT * FROM main.entry
     WHERE print_key = :print_key AND +user_id = :user_id AND removed_at IS NULL AND id <> :id
       AND variant_key = :variant_key AND lang = :lang AND condition = :condition
       AND grader IS :grader AND grade IS :grade AND location IS :location AND note IS :note
       AND paid IS :paid AND paid_on IS :paid_on AND own_price IS :own_price
     ORDER BY id LIMIT 1`,
  );
  return (line, exceptId = 0) => find.get({ ...line, user_id: userId, id: exceptId }) as EntryRow | undefined;
};

/**
 * Moves entries to the new key where the source has renamed a print. Without a user for all of them. Removed ones too,
 * because their pieces may be in another entry now.
 */
export const followMoves = (db: Db, userId: number | null = null): void => {
  const newKey = '(SELECT new_key FROM cat.moved WHERE old_key = entry.print_key)';
  // The facts name the print, too, in what the values are based on.
  db.prepare(
    `UPDATE main.entry SET print_key = ${newKey}, facts = replace(facts, '"' || print_key || '|', '"' || ${newKey} || '|')
     WHERE (:user IS NULL OR user_id = :user)
       AND EXISTS (SELECT 1 FROM cat.moved m JOIN cat.print p ON p.key = m.new_key WHERE m.old_key = entry.print_key)
       AND NOT EXISTS (SELECT 1 FROM cat.print WHERE key = entry.print_key)`,
  ).run({ user: userId });
};
