import type { CollectionRow } from '#shared/card.ts';
import { type Day, dayNumber, dayOf } from '#shared/days.ts';
import type { Cents } from '#shared/money.ts';
import { reduce } from '#shared/valuation.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { getSettings } from '../settings/service.ts';
import { type EntryRow, livingEntries } from './entries.ts';
import { type ValuedEntry, valueEntries } from './value.ts';

/** A stored value may be this many days older than wanted, for days on which the server was off. */
const GAP_DAYS = 3;

/** Newest value of each entry that is at least `back` days old, as far as it can be compared with today's. */
const storedValues = (db: Db, valued: readonly ValuedEntry[], target: number): Map<number, Cents> => {
  // With max() SQLite takes the other columns from the row that has the maximum.
  const rows = db
    .prepare(
      `SELECT d.entry_id AS id, max(d.day) AS day, d.value
       FROM json_each(?) wanted CROSS JOIN main.entry_day d ON d.entry_id = wanted.value AND d.day BETWEEN ? AND ?
       GROUP BY d.entry_id`,
    )
    .all(JSON.stringify(valued.map((v) => v.entry.id)), target - GAP_DAYS, target) as {
    id: number;
    day: number;
    value: Cents | null;
  }[];
  const basis = new Map(
    valued.map((v) => [v.entry.id, v.storedBasis?.key === v.basisKey ? v.storedBasis.since : null]),
  );
  const comparable = rows.flatMap(({ id, day, value }): [number, Cents][] => {
    const since = basis.get(id) ?? null;
    return value !== null && since !== null && since <= day ? [[id, value]] : [];
  });
  return new Map(comparable);
};

/**
 * Published value on that day, by entry. price_day has one row per change, so the newest one until then counts. If
 * nobody knew one yet, it is the first of the days that follow, up to `latest`.
 */
export const publishedValues = (
  db: Db,
  valued: readonly ValuedEntry[],
  target: number,
  latest = target,
): Map<number, Cents> => {
  const wanted = valued.flatMap(({ entry, product: p }) => (p ? [[entry.id, p.source, p.product, p.sub]] : []));
  if (wanted.length === 0) return new Map();
  const rows = db
    .prepare(
      `SELECT value ->> 0, coalesce(
         (SELECT d.value FROM cat.price_day d
          WHERE d.source = wanted.value ->> 1 AND d.product = wanted.value ->> 2 AND d.sub = wanted.value ->> 3
            AND d.day <= ? ORDER BY d.day DESC LIMIT 1),
         (SELECT d.value FROM cat.price_day d
          WHERE d.source = wanted.value ->> 1 AND d.product = wanted.value ->> 2 AND d.sub = wanted.value ->> 3
            AND d.day BETWEEN ? AND ? AND d.value IS NOT NULL ORDER BY d.day LIMIT 1))
       FROM json_each(?) wanted`,
    )
    .raw()
    .all(target, target + 1, latest, JSON.stringify(wanted)) as [number, Cents | null][];
  return new Map(rows.filter((row): row is [number, Cents] => row[1] !== null));
};

/**
 * Change of one piece since `back` days ago, or since the first price anybody knows if that is younger, by entry.
 * Entries without one are left out.
 *
 * Only figures of the same kind are compared, otherwise a corrected card, another source, another condition or a
 * switched deduction would look like a movement of the market. The stored value counts only if the entry has been
 * valued on the same basis (print, variant, deduction, published product, no own price) ever since that day. Otherwise
 * the published price of that day is used, with today's deduction applied to it.
 */
const changesSince = (db: Db, valued: readonly ValuedEntry[], today: Day, back: number): Map<number, Cents> => {
  const target = dayNumber(today) - back;
  const priced = valued.filter((v) => v.price.value !== null && v.price.origin !== 'own');
  const stored = storedValues(db, priced, target);
  const published = publishedValues(
    db,
    priced.filter((v) => !stored.has(v.entry.id)),
    target,
    dayNumber(today) - 1,
  );
  const changes = new Map<number, Cents>();
  for (const { entry, price, percent } of priced) {
    const market = published.get(entry.id);
    const then = stored.get(entry.id) ?? (market === undefined ? undefined : reduce(market, percent));
    if (then !== undefined) changes.set(entry.id, price.value! - then);
  }
  return changes;
};

/** Entries as the app shows them. */
export const rowsOf = (ctx: AppContext, userId: number, entries: readonly EntryRow[]): CollectionRow[] => {
  const today = dayOf(ctx.now());
  const valued = valueEntries(ctx.db, entries, getSettings(ctx.db, userId).factors, today);
  const change7 = changesSince(ctx.db, valued, today, 7);
  const change30 = changesSince(ctx.db, valued, today, 30);
  return valued.map((v) => ({
    ...v.card,
    id: v.entry.id,
    printKey: v.printKey,
    variantKey: v.entry.variant_key,
    variant: v.variant,
    finish: v.finish,
    edition: v.edition,
    condition: v.entry.condition,
    grader: v.entry.grader,
    grade: v.entry.grade,
    quantity: v.entry.quantity,
    location: v.entry.location,
    note: v.entry.note,
    paid: v.entry.paid,
    paidOn: v.entry.paid_on,
    ownPrice: v.entry.own_price,
    price: v.price,
    change7: change7.get(v.entry.id) ?? null,
    change30: change30.get(v.entry.id) ?? null,
    photo: v.entry.photo,
    addedAt: v.entry.added_at,
    updatedAt: v.entry.updated_at,
  }));
};

/** Only the given entries; removed and foreign ones are left out. */
export const listEntries = (ctx: AppContext, userId: number, ids: readonly number[]): CollectionRow[] =>
  rowsOf(ctx, userId, livingEntries(ctx.db, userId, ids));
