import { addDays, type Day } from '#shared/days.ts';
import type { Db } from '../db/open.ts';

/** Same limit as in the catalogue: an older Cardmarket value loses against a fresh one from TCGplayer. */
const FRESH_DAYS = 3;

/** TCGplayer products of owned cards that have no current Cardmarket value. Runs in the server process. */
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
    .all(game, addDays(today, -FRESH_DAYS)) as number[];
