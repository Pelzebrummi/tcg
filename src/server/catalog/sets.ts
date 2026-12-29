import type { SetInfo } from '#shared/api.ts';
import type { PrintSummary } from '#shared/card.ts';
import { dayOf } from '#shared/days.ts';
import type { AppContext } from '../context.ts';
import { cardIndex, langsOf } from './card-index.ts';
import { readSummaries } from './read.ts';

interface SetRow {
  id: number;
  key: string;
  name: string;
  name_alt: string | null;
  code: string | null;
  series: string | null;
  released: string | null;
  total: number | null;
}

/** Sets with cards in a language, newest first. Prints that exist in several languages count in each of them. */
export const listSets = (ctx: Pick<AppContext, 'db'>, userId: number, game: string, lang: string): SetInfo[] =>
  ctx.db.transaction(() => {
    const index = cardIndex(ctx.db);
    const rows = ctx.db
      .prepare('SELECT id, key, name, name_alt, code, series, released, total FROM cat.card_set WHERE game = ?')
      .all(game) as SetRow[];
    const details = new Map(rows.map((row) => [row.id, row]));
    const owned = new Set(
      ctx.db
        .prepare(
          `SELECT p.id FROM main.entry e
           LEFT JOIN cat.moved m ON m.old_key = e.print_key
           JOIN cat.print p ON p.key = coalesce(m.new_key, e.print_key)
           WHERE e.user_id = ? AND e.removed_at IS NULL AND e.game = ? AND e.lang = ?`,
        )
        .pluck()
        .all(userId, game, lang) as number[],
    );
    return index.sets.flatMap((set) => {
      const row = set.game === game ? details.get(set.id) : undefined;
      if (!row || (set.langs && !set.langs.includes(lang))) return [];
      const prints = set.prints.filter((id) => langsOf(index, set, id).includes(lang));
      if (prints.length === 0) return [];
      return {
        key: row.key,
        name: row.name,
        nameAlt: row.name_alt,
        code: row.code,
        series: row.series,
        released: row.released,
        total: row.total,
        game,
        lang,
        prints: prints.length,
        ownedPrints: prints.filter((id) => owned.has(id)).length,
      };
    });
  })();

/** All cards of a set by number, null when the catalogue does not know the set. */
export const listSetCards = (ctx: Pick<AppContext, 'db' | 'now'>, userId: number, key: string): PrintSummary[] | null =>
  ctx.db.transaction(() => {
    const set = cardIndex(ctx.db).sets.find((entry) => entry.key === key);
    return set ? readSummaries(ctx.db, set.prints, userId, dayOf(ctx.now())) : null;
  })();
