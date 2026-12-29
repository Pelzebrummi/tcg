import { gunzipSync } from 'node:zlib';
import type { CardText, PrintDetail, PublishedPrice } from '#shared/card.ts';
import { dayOf } from '#shared/days.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { printIds, readSummaries } from './read.ts';

const MAX_SIBLINGS = 60;

const HAS_LANG = `instr(',' || p.langs || ',', ',' || :lang || ',') > 0`;
/** Days between the releases of two sets; unknown dates count as far away. */
const DISTANCE = 'coalesce(abs(julianday(s.released) - julianday(own_set.released)), 1e9)';

/** The same card in other languages and print runs. Every language gets its closest release before any gets a second. */
const readSiblings = (db: Db, id: number): PrintDetail['siblings'] => {
  const rows = db
    .prepare(
      `SELECT p.key, p.langs, s.name AS setName, p.number,
         row_number() OVER (PARTITION BY s.lang ORDER BY ${DISTANCE}, p.reprint, p.number_sort, p.id) AS place
       FROM cat.print own
       JOIN cat.card_set own_set ON own_set.id = own.set_id
       JOIN cat.print p ON p.card_group = own.card_group AND p.id <> own.id
       JOIN cat.card_set s ON s.id = p.set_id
       WHERE own.id = ?
       ORDER BY place, ${DISTANCE}, p.id LIMIT ?`,
    )
    .all(id, MAX_SIBLINGS) as { key: string; langs: string; setName: string; number: string | null }[];
  return rows.map(({ key, langs, setName, number }) => ({ key, lang: langs.split(',')[0]!, setName, number }));
};

const readPublished = (db: Db, id: number): PublishedPrice[] =>
  db
    .prepare(
      `SELECT v.key AS variantKey, c.source, CASE c.source WHEN 'tcgplayer' THEN 'USD' ELSE 'EUR' END AS currency,
         c.day, c.trend, c.avg7, c.avg30, c.avg, c.low
       FROM cat.variant v JOIN cat.price c
         ON (c.source = 'cardmarket' AND c.product = v.cm_product AND c.sub = v.cm_sub)
         OR (c.source = 'tcgplayer' AND c.product = v.tcg_product AND c.sub = v.tcg_sub)
       WHERE v.print_id = ? AND coalesce(c.trend, c.avg7, c.avg30, c.avg, c.low) IS NOT NULL
       ORDER BY v.position, c.source`,
    )
    .all(id) as PublishedPrice[];

const readText = (db: Db, setId: number, key: string): CardText | null => {
  const body = db.prepare('SELECT body FROM cat.card_text WHERE set_id = ?').pluck().get(setId) as Buffer | undefined;
  if (!body) return null;
  return (JSON.parse(gunzipSync(body).toString()) as Record<string, CardText>)[key] ?? null;
};

/** Everything about one print, null when the catalogue does not know it. */
export const printDetail = (
  ctx: Pick<AppContext, 'db' | 'games' | 'now'>,
  userId: number,
  key: string,
): PrintDetail | null =>
  ctx.db.transaction(() => {
    const id = printIds(ctx.db, [key]).get(key);
    if (id === undefined) return null;
    const [summary] = readSummaries(ctx.db, [id], userId, dayOf(ctx.now()));
    if (!summary) return null;
    const row = ctx.db.prepare('SELECT set_id, refs FROM cat.print WHERE id = ?').get(id) as {
      set_id: number;
      refs: string;
    };
    const game = ctx.games.find((g) => g.meta.id === summary.game);
    return {
      ...summary,
      text: readText(ctx.db, row.set_id, summary.key),
      siblings: readSiblings(ctx.db, id),
      published: readPublished(ctx.db, id),
      links: game?.cardLinks({ key: summary.key, name: summary.name, refs: JSON.parse(row.refs) }) ?? [],
    };
  })();

/**
 * The same card in another language. Ordinary sets win over special reprints, then the closest release, then the
 * print whose rarity and number agree, because a set can contain a card twice.
 */
export const counterpart = (ctx: Pick<AppContext, 'db'>, printKey: string, lang: string): string | null => {
  const id = printIds(ctx.db, [printKey]).get(printKey);
  if (id === undefined) return null;
  const key = ctx.db
    .prepare(
      `SELECT p.key FROM cat.print own
       JOIN cat.card_set own_set ON own_set.id = own.set_id
       JOIN cat.print p ON p.id = own.id OR p.card_group = own.card_group
       JOIN cat.card_set s ON s.id = p.set_id
       WHERE own.id = :id AND ${HAS_LANG}
       ORDER BY p.id = own.id DESC, p.reprint, ${DISTANCE}, p.rarity_rank = own.rarity_rank DESC,
         p.number_short IS own.number_short DESC, p.number_sort, p.id
       LIMIT 1`,
    )
    .pluck()
    .get({ id, lang }) as string | undefined;
  return key ?? null;
};
