import type { CollectionRow } from '#shared/card.ts';
import { addDays, type Day } from '#shared/days.ts';
import { hasMarketPrice } from '#shared/valuation.ts';
import { FRESH_DAYS } from '../catalog/read.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { readPricesInfo } from '../jobs/info.ts';
import type { JobId } from '../jobs/types.ts';

/**
 * TCGplayer products of owned cards that have no Cardmarket value, or one that will be old as soon as the job that asks
 * has loaded the next file. Runs in the server process.
 */
export const wantedProducts = (db: Db, game: string, today: Day): number[] =>
  db
    .prepare(
      `SELECT DISTINCT v.tcg_product
       FROM main.entry e
       LEFT JOIN cat.moved m ON m.old_key = e.print_key
       JOIN cat.print p ON p.key = coalesce(m.new_key, e.print_key)
       JOIN cat.variant v ON v.print_id = p.id AND v.key = e.variant_key
       LEFT JOIN cat.price c ON c.source = 'cardmarket' AND c.product = v.cm_product AND c.sub = v.cm_sub
       WHERE e.game = ? AND e.removed_at IS NULL AND v.tcg_product IS NOT NULL
         AND (c.value IS NULL OR c.value_day < ?)
       ORDER BY v.tcg_product`,
    )
    .pluck()
    .all(game, addDays(readPricesInfo(db, game)?.day ?? today, 1 - FRESH_DAYS)) as number[];

/**
 * Starts the price job for cards whose only price is one in dollars that was never loaded, because nobody owned such a
 * card. Otherwise a new card would have no price until the next morning. The caller does not wait for it.
 */
export const loadMissing = ({ db, jobs }: Pick<AppContext, 'db' | 'jobs'>, rows: readonly CollectionRow[]): void => {
  const unknown = db.prepare(
    `SELECT 1 FROM cat.print p JOIN cat.variant v ON v.print_id = p.id
     WHERE p.key = ? AND v.key = ? AND v.tcg_product IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM cat.price WHERE source = 'tcgplayer' AND product = v.tcg_product AND sub = v.tcg_sub)`,
  );
  const missing = rows.filter(
    ({ price, condition, printKey, variantKey }) =>
      price.value === null && hasMarketPrice(condition) && unknown.get(printKey, variantKey),
  );
  for (const game of new Set(missing.map((row) => row.game))) {
    const id: JobId = `prices:${game}`;
    const isRunning = jobs.states().some((job) => job.id === id && job.state === 'running');
    const run = jobs.run(id);
    // It began with the cards of that moment.
    if (isRunning) void run.then(() => jobs.run(id));
  }
};
