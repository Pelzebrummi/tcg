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

/** Equal pieces. Without `was` they have come since the first day. */
interface Pieces {
  count: number;
  was?: Lot;
  /** The step with which they last left the collection. */
  left?: Step;
}

/** Pieces and what they are now. Without `now` they are gone. */
interface Share extends Pieces {
  now?: ValuedEntry;
}

/** So many pieces that went from one entry to another. Without the first they were new, without the second they left. */
interface Step {
  source: number | null;
  target: number | null;
  quantity: number;
  day: number;
  /** The change it belongs to, and the one that change took back. */
  change: number;
  undoes: number | null;
  isAdded: 0 | 1;
}

const keyOn = (day: number, basis: Basis | null): string | null => {
  let state: Basis | null | undefined = basis;
  while (state && state.since > day) state = state.before;
  return state?.key ?? null;
};

/** Says the same with the current names of prints. An entry only follows a new name while it is about that print. */
const renamer = (db: Db): ((piece: string) => string) => {
  const moved = db
    .prepare('SELECT old_key, new_key FROM cat.moved WHERE NOT EXISTS (SELECT 1 FROM cat.print WHERE key = old_key)')
    .raw()
    .all() as [string, string][];
  const names = new Map(moved);
  return (piece) => piece.replace(/^[^|]+(?=\|)/, (print) => names.get(print) ?? print);
};

// Removed entries too: their pieces may be in another one now.
const lotsOf = (db: Db, userId: number, day: number): Lot[] => {
  const lots = db
    .prepare(
      `SELECT e.id, d.quantity, d.value, e.facts ->> '$.piece' AS piece
       FROM main.entry e CROSS JOIN main.entry_day d ON d.entry_id = e.id AND d.day = ? WHERE e.user_id = ?`,
    )
    .all(day, userId) as Lot[];
  const renamed = renamer(db);
  return lots.map((lot) => {
    const piece = lot.piece && keyOn(day, JSON.parse(lot.piece) as Basis);
    return { ...lot, piece: piece && renamed(piece) };
  });
};

const stepsSince = (db: Db, userId: number, day: number): Step[] =>
  db
    .prepare(
      `SELECT m.from_id AS source, m.to_id AS target, m.quantity, m.day, c.id AS change, c.undoes, c.kind = 'add' AS isAdded
       FROM main.entry_move m JOIN main.change c ON c.id = m.change_id
       WHERE m.day > ? AND c.user_id = ? ORDER BY m.id`,
    )
    .all(day, userId) as Step[];

/** Takes pieces off a pile, first those that came last. Where not enough of them fit, the others are new. */
const takeOff = (pile: Pieces[], wanted: number, fits: (pieces: Pieces) => boolean = () => true): Pieces[] => {
  const taken: Pieces[] = [];
  let open = wanted;
  while (open > 0) {
    const last = pile.findLastIndex(fits);
    if (last < 0) return [...taken, { count: open }];
    const pieces = pile[last]!;
    const count = Math.min(pieces.count, open);
    pile.splice(last, 1, ...(count < pieces.count ? [{ ...pieces, count: pieces.count - count }] : []));
    taken.unshift({ ...pieces, count });
    open -= count;
  }
  return taken;
};

/**
 * Follows the pieces of the first day through everything that has happened since. Nobody knows which of several equal
 * ones was sold, moved or corrected. It is taken to be the one that came last, as after a scan that was wrong.
 */
const follow = (lots: readonly Lot[], steps: readonly Step[], valued: readonly ValuedEntry[]): Share[] => {
  const piles = new Map<number, Pieces[]>(lots.map((was) => [was.id, [{ count: was.quantity, was }]]));
  /** By the entry they have left, because the same ones may come back. */
  const gone = new Map<number, Pieces[]>();
  const pileOf = (id: number, places = piles): Pieces[] => {
    const pile = places.get(id) ?? [];
    places.set(id, pile);
    return pile;
  };
  /** Whether pieces that come without another entry are these again. */
  const isBack = ({ day, undoes, isAdded }: Step, { left }: Pieces): boolean => {
    if (undoes !== null) return left?.change === undoes;
    // A quantity that is raised again on the same day was only a slip.
    return !isAdded && left?.day === day;
  };
  for (const step of steps) {
    const { source, target, quantity } = step;
    const pieces =
      source !== null
        ? takeOff(pileOf(source), quantity)
        : takeOff(pileOf(target!, gone), quantity, (some) => isBack(step, some));
    if (target !== null) pileOf(target).push(...pieces);
    else pileOf(source!, gone).push(...pieces.map((some) => ({ ...some, left: step })));
  }
  const shares = valued.flatMap((now): Share[] => {
    const { id, quantity } = now.entry;
    const pile = pileOf(id);
    const surplus = pile.reduce((sum, { count }) => sum + count, 0) - quantity;
    // Only versions before the fourth of the database and a wrong clock leave a difference.
    if (surplus > 0) pileOf(id, gone).push(...takeOff(pile, surplus));
    if (surplus < 0) pile.push({ count: -surplus });
    piles.delete(id);
    return pile.map((pieces) => ({ ...pieces, now }));
  });
  return [...shares, ...[...piles.values(), ...gone.values()].flat()];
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
  const shares = follow(lots, stepsSince(ctx.db, userId, start), valuedNow(ctx, userId, null, today));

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
