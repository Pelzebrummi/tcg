import type { ValueChange } from '#shared/api.ts';
import { type Day, dayNumber, dayOf } from '#shared/days.ts';
import type { Cents } from '#shared/money.ts';
import { reduce } from '#shared/valuation.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { isNoticeable } from '../prices/store.ts';
import { pastOfAll, valuedNow } from './history.ts';
import { publishedValues } from './rows.ts';
import type { ValuedEntry } from './value.ts';

/** The pieces of one entry on the first day. */
interface Lot {
  id: number;
  /** What its value depended on as far as it is up to the owner. Null when that has changed since. */
  piece: string | null;
  quantity: number;
  value: Cents | null;
}

/** Pieces on the first day and now. Without `was` they have come since, without `now` they are gone. */
interface Share {
  count: number;
  was?: Lot;
  now?: ValuedEntry;
}

// Removed entries too: their pieces may be in another one now.
const lotsOf = (db: Db, userId: number, day: number): Lot[] =>
  db
    .prepare(
      `SELECT e.id, d.quantity, d.value,
         CASE WHEN e.facts ->> '$.piece.since' <= d.day THEN e.facts ->> '$.piece.key' END AS piece
       FROM main.entry e CROSS JOIN main.entry_day d ON d.entry_id = e.id AND d.day = ? WHERE e.user_id = ?`,
    )
    .all(day, userId) as Lot[];

/** Names the group of entries between which pieces were moved after that day. Most entries are a group of their own. */
const groupsOf = (db: Db, userId: number, day: number): ((id: number) => number) => {
  const moves = db
    .prepare(
      `SELECT m.from_id, m.to_id FROM main.entry_move m JOIN main.entry e ON e.id = m.from_id
       WHERE m.day > ? AND e.user_id = ?`,
    )
    .raw()
    .all(day, userId) as [number, number][];
  const next = new Map<number, number>();
  const groupOf = (id: number): number => {
    let last = id;
    while (next.has(last)) last = next.get(last)!;
    return last;
  };
  for (const [from, to] of moves) {
    const [a, b] = [groupOf(from), groupOf(to)];
    if (a !== b) next.set(a, b);
  }
  return groupOf;
};

/**
 * Finds the pieces of the first day again. Most are in the entry they were in. The others may have moved to another
 * one, because an entry was split or two were joined, preferably to one that counts in the same way.
 */
const pairUp = (lots: readonly Lot[], valued: readonly ValuedEntry[], groupOf: (id: number) => number): Share[] => {
  const before = lots.map((was) => ({ was, left: was.quantity }));
  const after = valued.map((now) => ({ now, left: now.entry.quantity }));
  const shares: Share[] = [];
  const match = (keyThen: (was: Lot) => unknown, keyNow: (now: ValuedEntry) => unknown) => {
    const open = Map.groupBy(before, ({ was }) => keyThen(was));
    for (const to of after) {
      for (const from of open.get(keyNow(to.now)) ?? []) {
        const count = Math.min(from.left, to.left);
        if (count === 0) continue;
        from.left -= count;
        to.left -= count;
        shares.push({ count, was: from.was, now: to.now });
      }
    }
  };
  match(
    (was) => was.id,
    (now) => now.entry.id,
  );
  match(
    (was) => `${groupOf(was.id)}|${was.piece}`,
    (now) => `${groupOf(now.entry.id)}|${now.pieceKey}`,
  );
  match(
    (was) => groupOf(was.id),
    (now) => groupOf(now.entry.id),
  );
  for (const { was, left } of before) shares.push({ count: left, was });
  for (const { now, left } of after) shares.push({ count: left, now });
  return shares;
};

/**
 * Tells apart what has changed the value of the collection since a day: prices, pieces that came and went, or what the
 * owner has corrected about the others. As in all totals, an unknown price counts nothing.
 */
export const valueChange = async (ctx: AppContext, userId: number, from: Day): Promise<ValueChange> => {
  const today = dayOf(ctx.now());
  const past = await pastOfAll(ctx.db, userId, 0, dayNumber(today));
  // A day that was not recorded is like the last one before it.
  const start = past.findLast(({ day }) => day <= dayNumber(from))?.day ?? -1;
  const lots = lotsOf(ctx.db, userId, start);
  const shares = pairUp(lots, valuedNow(ctx, userId, null, today), groupsOf(ctx.db, userId, start));

  const edited = shares.flatMap(({ was, now }) => (was && now && was.piece !== now.pieceKey ? [now] : []));
  const published = publishedValues(ctx.db, edited, start);
  /** What a piece would have been worth then, had it been as it is now. */
  const likeNow = (was: Lot, now: ValuedEntry): Cents => {
    if (was.piece === now.pieceKey) return was.value ?? 0;
    const market = published.get(now.entry.id);
    // A price that nobody knew then has become known. Otherwise it cannot be told what the price has done since.
    if (market === undefined) return was.value === null ? 0 : (now.price.value ?? 0);
    const like = reduce(market, now.percent);
    // Published values are only recorded when they change noticeably, so it may well have been the same.
    return was.value === null || isNoticeable(was.value, like) ? like : was.value;
  };

  const change: ValueChange = { byPrices: 0, byPieces: 0, byEdits: 0 };
  for (const { count, was, now } of shares) {
    const then = was?.value ?? 0;
    const value = now?.price.value ?? 0;
    if (was && now) {
      const like = likeNow(was, now);
      change.byPrices += count * (value - like);
      change.byEdits += count * (like - then);
    } else change.byPieces += count * (value - then);
  }
  return change;
};
