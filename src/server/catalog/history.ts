import type { PriceHistory } from '#shared/api.ts';
import { dayFromNumber, dayOf } from '#shared/days.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { PRICE_COLUMNS, PRICE_JOINS, type PriceRow, priceOf, printIds } from './read.ts';

type Points = PriceHistory['points'];

interface VariantRow extends PriceRow {
  cm_product: number | null;
  cm_sub: string | null;
  tcg_product: number | null;
  tcg_sub: string | null;
}

const pointsOf = (rows: { day: number; value: number }[]): Points =>
  rows.map((row) => ({ day: dayFromNumber(row.day), value: row.value }));

const published = (db: Db, source: string, product: number | null, sub: string | null): Points =>
  pointsOf(
    db
      .prepare('SELECT day, value FROM cat.price_day WHERE source = ? AND product = ? AND sub = ? ORDER BY day')
      .all(source, product, sub) as { day: number; value: number }[],
  );

/** What the user's own pieces of the card were worth, for cards without a published history. */
const ownValues = (db: Db, userId: number, printKeys: readonly string[], variantKey: string): Points =>
  pointsOf(
    db
      .prepare(
        `SELECT d.day, CAST(round(1.0 * sum(d.value * d.quantity) / sum(d.quantity)) AS INTEGER) AS value
         FROM main.entry e JOIN main.entry_day d ON d.entry_id = e.id
         WHERE e.user_id = ? AND e.print_key IN (SELECT value FROM json_each(?)) AND e.variant_key = ?
           AND d.value IS NOT NULL AND d.quantity > 0
         GROUP BY d.day ORDER BY d.day`,
      )
      .all(userId, JSON.stringify(printKeys), variantKey) as { day: number; value: number }[],
  );

/** Value of one variant over time, oldest first. The last point is the current value. */
export const priceHistory = (
  ctx: Pick<AppContext, 'db' | 'now'>,
  userId: number,
  printKey: string,
  variantKey: string,
): PriceHistory => {
  const { db } = ctx;
  const id = printIds(db, [printKey]).get(printKey);
  const currentKey =
    id === undefined ? undefined : (db.prepare('SELECT key FROM cat.print WHERE id = ?').pluck().get(id) as string);
  const own = () => ownValues(db, userId, currentKey ? [printKey, currentKey] : [printKey], variantKey);

  const variant = db
    .prepare(
      `SELECT v.cm_product, v.cm_sub, v.tcg_product, v.tcg_sub, ${PRICE_COLUMNS}
       FROM cat.variant v ${PRICE_JOINS} WHERE v.print_id = ? AND v.key = ?`,
    )
    .get(id ?? null, variantKey) as VariantRow | undefined;
  if (!variant) return { points: own() };

  const today = priceOf(variant, dayOf(ctx.now()));
  const fromTcgplayer = today.origin === 'tcgplayer' || (today.origin === null && variant.cm_product === null);
  const points = fromTcgplayer
    ? published(db, 'tcgplayer', variant.tcg_product, variant.tcg_sub)
    : published(db, 'cardmarket', variant.cm_product, variant.cm_sub);
  if (points.length === 0) {
    const owned = own();
    if (owned.length > 0) return { points: owned };
  }
  if (today.value === null || today.day === null) return { points };
  const { day, value } = today;
  return { points: [...points.filter((point) => point.day < day), { day, value }] };
};
