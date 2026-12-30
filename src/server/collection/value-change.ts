import type { ValueChange } from '#shared/api.ts';
import { type Day, dayNumber, dayOf } from '#shared/days.ts';
import type { Cents } from '#shared/money.ts';
import { reduce } from '#shared/valuation.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { isNoticeable } from '../prices/store.ts';
import { pastOfAll, valuedNow } from './history.ts';
import { publishedValues } from './rows.ts';
import type { Basis, ValuedEntry } from './value.ts';

/** The pieces of one entry on the first day. */
interface Lot {
  id: number;
  /** What its value depended on as far as it is up to the owner. Null when nobody remembers. */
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

const keyOn = (day: number, basis: Basis | null): string | null => {
  let state: Basis | null | undefined = basis;
  while (state && state.since > day) state = state.before;
  return state?.key ?? null;
};

// Removed entries too: their pieces may be in another one now.
const lotsOf = (db: Db, userId: number, day: number): Lot[] => {
  const lots = db
    .prepare(
      `SELECT e.id, d.quantity, d.value, e.facts ->> '$.piece' AS piece
       FROM main.entry e CROSS JOIN main.entry_day d ON d.entry_id = e.id AND d.day = ? WHERE e.user_id = ?`,
    )
    .all(day, userId) as Lot[];
  return lots.map((lot) => ({ ...lot, piece: lot.piece && keyOn(day, JSON.parse(lot.piece) as Basis) }));
};

interface Moves {
  /** Names the entries between which pieces were moved. Most entries are a group of their own. */
  groupOf(id: number): number;
  /** How many pieces an entry has got from others. Negative when it has given some away. */
  got: Map<number, number>;
}

/** What was moved after that day. What was moved back does not count. */
const movesSince = (db: Db, userId: number, day: number): Moves => {
  const moves = db
    .prepare(
      `SELECT min(from_id, to_id) AS one, max(from_id, to_id) AS other,
         sum(CASE WHEN from_id < to_id THEN m.quantity ELSE -m.quantity END) AS pieces
       FROM main.entry_move m JOIN main.entry e ON e.id = m.from_id
       WHERE m.day > ? AND e.user_id = ? GROUP BY one, other HAVING pieces <> 0`,
    )
    .raw()
    .all(day, userId) as [number, number, number][];
  const got = new Map<number, number>();
  const next = new Map<number, number>();
  const groupOf = (id: number): number => {
    let last = id;
    while (next.has(last)) last = next.get(last)!;
    return last;
  };
  for (const [one, other, pieces] of moves) {
    got.set(one, (got.get(one) ?? 0) - pieces);
    got.set(other, (got.get(other) ?? 0) + pieces);
    const [a, b] = [groupOf(one), groupOf(other)];
    if (a !== b) next.set(a, b);
  }
  return { groupOf, got };
};

/**
 * Finds the pieces of the first day again. Most are in the entry they were in. As many as were moved are in another
 * one, because an entry was split or two were joined, preferably in one that counts in the same way.
 */
const pairUp = (lots: readonly Lot[], valued: readonly ValuedEntry[], { groupOf, got }: Moves): Share[] => {
  const before = lots.map((was) => ({ was, left: was.quantity, given: -(got.get(was.id) ?? 0) }));
  const after = valued.map((now) => ({ now, left: now.entry.quantity, got: got.get(now.entry.id) ?? 0 }));
  const shares: Share[] = [];
  const byEntry = Map.groupBy(before, ({ was }) => was.id);
  for (const to of after) {
    for (const from of byEntry.get(to.now.entry.id) ?? []) {
      const count = Math.min(from.left, to.left);
      from.left -= count;
      to.left -= count;
      shares.push({ count, was: from.was, now: to.now });
    }
  }
  const match = (keyThen: (was: Lot) => unknown, keyNow: (now: ValuedEntry) => unknown) => {
    const open = Map.groupBy(before, ({ was }) => keyThen(was));
    for (const to of after) {
      for (const from of open.get(keyNow(to.now)) ?? []) {
        const count = Math.min(from.left, from.given, to.left, to.got);
        if (count <= 0) continue;
        from.left -= count;
        from.given -= count;
        to.left -= count;
        to.got -= count;
        shares.push({ count, was: from.was, now: to.now });
      }
    }
  };
  match(
    (was) => `${groupOf(was.id)}|${was.piece}`,
    (now) => `${groupOf(now.entry.id)}|${now.pieceKey}`,
  );
  match(
    (was) => groupOf(was.id),
    (now) => groupOf(now.entry.id),
  );
  // What is left then was sold or bought.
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
  const shares = pairUp(lots, valuedNow(ctx, userId, null, today), movesSince(ctx.db, userId, start));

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
