import { type Day, dayNumber, dayOf } from '#shared/days.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { followMovedSets } from '../reports/service.ts';
import { getSettings } from '../settings/service.ts';
import { followMoves, livingEntries, writeTransaction } from './entries.ts';
import { type Basis, type StoredFacts, type ValuedEntry, valueEntries } from './value.ts';

/** So many states of a piece are remembered. Whoever tries something out and changes it back needs three. */
const STATES = 20;

const shortened = ({ before, ...basis }: Basis, states: number): Basis =>
  before && states > 1 ? { ...basis, before: shortened(before, states - 1) } : basis;

const continued = (stored: Basis | null, key: string, today: number, states: number): Basis => {
  if (!stored) return { key, since: today };
  // A later day comes from a clock that was ahead.
  if (stored.key === key) return { ...stored, since: Math.min(stored.since, today) };
  // Only the last state of a day is recorded. What is changed back on the same day has never been different.
  const before = stored.since < today ? stored : stored.before;
  if (before?.key === key) return before;
  return shortened({ key, since: today, ...(before && { before }) }, states);
};

/** Stores quantity and value of these entries of a user for the day, together with the current card facts. */
export const writeDay = (db: Db, userId: number, entries: readonly ValuedEntry[], day: Day): void => {
  // A day before the account existed comes from a wrong clock, for example after a power cut. It would stay for good.
  const created = db.prepare('SELECT created_at FROM main.user WHERE id = ?').pluck().get(userId) as string;
  if (day < dayOf(new Date(created))) return;
  const number = dayNumber(day);
  // After a clock that was ahead, this day and later ones may already be added up, and pieces have moved on days to come.
  db.prepare('DELETE FROM main.user_day WHERE user_id = ? AND day >= ?').run(userId, number);
  db.prepare(
    `UPDATE main.entry_move SET day = :day
     WHERE day > :day AND (SELECT user_id FROM main.change WHERE id = change_id) = :userId`,
  ).run({ day: number, userId });
  const putDay = db.prepare(
    'INSERT OR REPLACE INTO main.entry_day (entry_id, day, quantity, value) VALUES (?, ?, ?, ?)',
  );
  const putFacts = db.prepare('UPDATE main.entry SET facts = ? WHERE id = ?');
  for (const v of entries) {
    const facts: StoredFacts = {
      ...v.card,
      variant: v.variant,
      finish: v.finish,
      edition: v.edition,
      market: v.market,
      basis: continued(v.storedBasis, v.basisKey, number, 2),
      piece: continued(v.storedPiece, v.pieceKey, number, STATES),
    };
    const text = JSON.stringify(facts);
    if (text !== v.entry.facts) putFacts.run(text, v.entry.id);
    putDay.run(v.entry.id, number, v.entry.quantity, v.price.value);
  }
};

/** Writes the day of a whole collection anew. */
export const snapshotUser = (db: Db, userId: number, day: Day): void => {
  // A clock that was ahead may have written it before, with entries that were removed since.
  db.prepare(
    `DELETE FROM main.entry_day WHERE day = ?
     AND entry_id IN (SELECT id FROM main.entry WHERE user_id = ? AND removed_at IS NOT NULL)`,
  ).run(dayNumber(day), userId);
  const { factors } = getSettings(db, userId);
  writeDay(db, userId, valueEntries(db, livingEntries(db, userId), factors, day), day);
};

/**
 * Makes sure that a day has either no rows or the rows of the whole collection. Without this, a change shortly after
 * midnight would leave a day on which the collection seems to consist of that one card.
 */
export const completeDay = (db: Db, userId: number, day: Day): void => {
  const missing = db
    .prepare(
      `SELECT 1 FROM main.entry e WHERE e.user_id = ? AND e.removed_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM main.entry_day d WHERE d.entry_id = e.id AND d.day = ?) LIMIT 1`,
    )
    .get(userId, dayNumber(day));
  if (missing) snapshotUser(db, userId, day);
};

/** Writes today's value of every entry and refreshes the stored card facts. Runs after every price update. */
export const snapshotDay = (ctx: AppContext, day: Day): void =>
  writeTransaction(ctx.db, () => {
    followMoves(ctx.db);
    followMovedSets(ctx.db);
    const users = ctx.db.prepare('SELECT id FROM main.user').pluck().all() as number[];
    for (const userId of users) snapshotUser(ctx.db, userId, day);
  });
