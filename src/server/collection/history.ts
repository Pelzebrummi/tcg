import type { HistoryPoint, HistoryQuery } from '#shared/api.ts';
import { dayFromNumber, dayNumber, dayOf } from '#shared/days.ts';
import type { AppContext } from '../context.ts';
import { getSettings } from '../settings/service.ts';
import { livingEntries } from './entries.ts';
import { valueEntries } from './value.ts';

/**
 * Value of the collection, or of some entries, on every recorded day. Entries that were removed later still count
 * for the days before. Today is always computed from the current state and prices. Foreign ids count nothing.
 */
export const valueHistory = (ctx: AppContext, userId: number, { entryIds, from }: HistoryQuery): HistoryPoint[] =>
  ctx.db.transaction(() => {
    const today = dayOf(ctx.now());
    // CROSS JOIN reads the days entry by entry. Left alone, SQLite goes day by day, which takes 20 times as long.
    const past = ctx.db
      .prepare(
        `SELECT d.day, coalesce(sum(d.quantity * d.value), 0) AS value, sum(d.quantity) AS quantity,
           sum(CASE WHEN d.value IS NULL THEN d.quantity ELSE 0 END) AS withoutPrice
         FROM main.entry e CROSS JOIN main.entry_day d ON d.entry_id = e.id
         WHERE e.user_id = :user AND d.day >= :from AND d.day < :today
           AND (:ids IS NULL OR e.id IN (SELECT value FROM json_each(:ids)))
         GROUP BY d.day ORDER BY d.day`,
      )
      .all({
        user: userId,
        from: from === null ? 0 : dayNumber(from),
        today: dayNumber(today),
        ids: entryIds && JSON.stringify(entryIds),
      }) as (Omit<HistoryPoint, 'day'> & { day: number })[];
    const points: HistoryPoint[] = past.map((point) => ({ ...point, day: dayFromNumber(point.day) }));
    if (from !== null && from > today) return points;

    const entries = livingEntries(ctx.db, userId, entryIds ?? undefined);
    if (entries.length === 0 && points.length === 0) return points;
    const now: HistoryPoint = { day: today, value: 0, quantity: 0, withoutPrice: 0 };
    for (const { entry, price } of valueEntries(ctx.db, entries, getSettings(ctx.db, userId).factors, today)) {
      now.quantity += entry.quantity;
      if (price.value === null) now.withoutPrice += entry.quantity;
      else now.value += price.value * entry.quantity;
    }
    points.push(now);
    return points;
  })();
