import { setImmediate as nextTurn } from 'node:timers/promises';
import type { HistoryPoint, HistoryQuery } from '#shared/api.ts';
import { type Day, dayFromNumber, dayNumber, dayOf } from '#shared/days.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { getSettings } from '../settings/service.ts';
import { livingEntries } from './entries.ts';
import { type ValuedEntry, valueEntries } from './value.ts';

/** Sums of one day. Days are numbers here, see dayNumber. */
type Sums = Omit<HistoryPoint, 'day'> & { day: number };

/** Entries per query. A few years of these take well under half a second, also on a small server. */
const PART = 200;

// CROSS JOIN reads the days entry by entry. Left alone, SQLite goes day by day, which takes 20 times as long.
const SUMS = `SELECT d.day, coalesce(sum(d.quantity * d.value), 0) AS value, sum(d.quantity) AS quantity,
    sum(CASE WHEN d.value IS NULL THEN d.quantity ELSE 0 END) AS withoutPrice
  FROM json_each(:ids) wanted CROSS JOIN main.entry_day d ON d.entry_id = wanted.value
  WHERE d.day >= :from AND d.day < :today GROUP BY d.day ORDER BY d.day`;

const addUp = async (db: Db, ids: number[], from: number, today: number): Promise<Sums[]> => {
  const query = db.prepare(SUMS);
  const days = new Map<number, Sums>();
  for (let i = 0; i < ids.length; i += PART) {
    if (i > 0) await nextTurn();
    for (const sums of query.all({ ids: JSON.stringify(ids.slice(i, i + PART)), from, today }) as Sums[]) {
      const known = days.get(sums.day);
      if (!known) days.set(sums.day, sums);
      else for (const key of ['value', 'quantity', 'withoutPrice'] as const) known[key] += sums[key];
    }
  }
  return [...days.values()].sort((a, b) => a.day - b.day);
};

/** Nothing changes a past day any more, so the sums over everything are computed once and stored. */
export const pastOfAll = async (db: Db, userId: number, from: number, today: number): Promise<Sums[]> => {
  const stored = db.prepare('SELECT max(day) FROM main.user_day WHERE user_id = ? AND day < ?').pluck();
  const last = stored.get(userId, today) as number | null;
  const ids = db.prepare('SELECT id FROM main.entry WHERE user_id = ?').pluck().all(userId) as number[];
  const missing = await addUp(db, ids, (last ?? -1) + 1, today);
  // Another request may have been faster in the meantime.
  const store = db.prepare('INSERT OR IGNORE INTO main.user_day VALUES (?, :day, :value, :quantity, :withoutPrice)');
  db.transaction(() => {
    for (const sums of missing) store.run(userId, sums);
  })();
  return db
    .prepare(
      `SELECT day, value, quantity, without_price AS withoutPrice FROM main.user_day
       WHERE user_id = ? AND day >= ? AND day < ? ORDER BY day`,
    )
    .all(userId, from, today) as Sums[];
};

const pastOfSome = (db: Db, userId: number, entryIds: number[], from: number, today: number): Promise<Sums[]> => {
  const own = db
    .prepare('SELECT id FROM main.entry WHERE user_id = ? AND id IN (SELECT value FROM json_each(?))')
    .pluck()
    .all(userId, JSON.stringify(entryIds)) as number[];
  return addUp(db, own, from, today);
};

export const valuedNow = ({ db }: AppContext, userId: number, entryIds: number[] | null, today: Day): ValuedEntry[] =>
  valueEntries(db, livingEntries(db, userId, entryIds ?? undefined), getSettings(db, userId).factors, today);

const present = (ctx: AppContext, userId: number, entryIds: number[] | null, today: Day): HistoryPoint | null => {
  const entries = valuedNow(ctx, userId, entryIds, today);
  const now: HistoryPoint = { day: today, value: 0, quantity: 0, withoutPrice: 0 };
  for (const { entry, price } of entries) {
    now.quantity += entry.quantity;
    if (price.value === null) now.withoutPrice += entry.quantity;
    else now.value += price.value * entry.quantity;
  }
  return entries.length > 0 ? now : null;
};

/**
 * Value of the collection, or of some entries, on every recorded day. Entries that were removed later still count
 * for the days before. Today is always computed from the current state and prices. Foreign ids count nothing.
 */
export const valueHistory = async (
  ctx: AppContext,
  userId: number,
  { entryIds, from }: HistoryQuery,
): Promise<HistoryPoint[]> => {
  const today = dayOf(ctx.now());
  const first = from === null ? 0 : dayNumber(from);
  const past = entryIds
    ? await pastOfSome(ctx.db, userId, entryIds, first, dayNumber(today))
    : await pastOfAll(ctx.db, userId, first, dayNumber(today));
  const points: HistoryPoint[] = past.map((sums) => ({ ...sums, day: dayFromNumber(sums.day) }));
  if (from !== null && from > today) return points;
  const now = present(ctx, userId, entryIds, today);
  if (now) points.push(now);
  else if (points.length > 0) points.push({ day: today, value: 0, quantity: 0, withoutPrice: 0 });
  return points;
};
