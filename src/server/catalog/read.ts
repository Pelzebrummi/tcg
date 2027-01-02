import type { CardFacts, PriceInfo, PrintSummary, VariantInfo } from '#shared/card.ts';
import { type Day, daysBetween } from '#shared/days.ts';
import type { AttrValue } from '#shared/game.ts';
import type { ProductType } from '#shared/products.ts';
import type { PriceFlag } from '#shared/valuation.ts';
import type { Db } from '../db/open.ts';

/** Select list for a print `p` joined with its set `s`. Pass the row to factsOf. */
export const FACT_COLUMNS = `
  p.id AS print_id, p.key AS print_key, p.game, p.product, p.langs, p.name, p.name_alt, p.number, p.number_sort, p.rarity,
  p.rarity_rank, p.category, p.artist, p.image, p.attrs, s.key AS set_key, s.name AS set_name,
  s.name_alt AS set_name_alt, s.code AS set_code, s.series AS set_series, s.released AS set_released`;

export interface FactRow {
  print_id: number;
  print_key: string;
  game: string;
  product: ProductType | null;
  langs: string;
  name: string;
  name_alt: string | null;
  number: string | null;
  number_sort: number;
  rarity: string | null;
  rarity_rank: number;
  category: string | null;
  artist: string | null;
  image: string | null;
  attrs: string;
  set_key: string;
  set_name: string;
  set_name_alt: string | null;
  set_code: string | null;
  set_series: string | null;
  set_released: string | null;
}

export const factsOf = (row: FactRow): CardFacts => ({
  game: row.game,
  lang: row.langs.split(',')[0]!,
  product: row.product,
  name: row.name,
  nameAlt: row.name_alt,
  number: row.number,
  numberSort: row.number_sort,
  set: {
    key: row.set_key,
    name: row.set_name,
    nameAlt: row.set_name_alt,
    code: row.set_code,
    series: row.set_series,
    released: row.set_released,
  },
  rarity: row.rarity,
  rarityRank: row.rarity_rank,
  category: row.category,
  artist: row.artist,
  image: row.image,
  attrs: JSON.parse(row.attrs) as Record<string, AttrValue>,
});

/** Whether another edition of the same card has the same price. */
const shared = (source: 'cm' | 'tcg') =>
  `EXISTS (SELECT 1 FROM cat.variant o WHERE o.print_id = v.print_id AND o.edition IS NOT v.edition
     AND o.${source}_product = v.${source}_product AND o.${source}_sub = v.${source}_sub)`;

/** Joins and select list for the price of a variant `v`. Pass the row to priceOf. */
export const PRICE_JOINS = `
  LEFT JOIN cat.price cm ON cm.source = 'cardmarket' AND cm.product = v.cm_product AND cm.sub = v.cm_sub
  LEFT JOIN cat.price tp ON tp.source = 'tcgplayer' AND tp.product = v.tcg_product AND tp.sub = v.tcg_sub`;
export const PRICE_COLUMNS = `
  v.estimate, cm.value AS cm_value, cm.value_day AS cm_day, cm.flags AS cm_flags, ${shared('cm')} AS cm_shared,
  tp.value AS tp_value, tp.value_day AS tp_day, tp.flags AS tp_flags, ${shared('tcg')} AS tp_shared,
  (SELECT m.value ->> '$.day' FROM cat.print o JOIN cat.meta m ON m.key = 'prices:' || o.game
   WHERE o.id = v.print_id) AS file_day`;

export interface PriceRow {
  estimate: number | null;
  cm_value: number | null;
  cm_day: string | null;
  cm_flags: string | null;
  cm_shared: number;
  tp_value: number | null;
  tp_day: string | null;
  tp_flags: string | null;
  tp_shared: number;
  /** Day of the last price file of the game. */
  file_day: string | null;
}

/** A figure that was not confirmed for longer than this is old. */
export const FRESH_DAYS = 3;

export const NO_PRICE: PriceInfo = { value: null, origin: null, day: null, flags: [] };

/**
 * Cardmarket first, then TCGplayer; a fresh figure beats an old one. Fresh means that the last price file still had it:
 * when Cardmarket publishes nothing for a week, a collection must not switch to dollar prices.
 */
export const priceOf = (row: PriceRow, today: Day): PriceInfo => {
  const read = (
    origin: 'cardmarket' | 'tcgplayer',
    value: number | null,
    day: string | null,
    flags: string | null,
    isShared: number,
  ) =>
    value === null || day === null
      ? []
      : [
          {
            origin,
            value,
            day,
            flags: flags ? (flags.split(',') as PriceFlag[]) : [],
            isShared,
            fresh: daysBetween(day, row.file_day ?? today) <= FRESH_DAYS,
          },
        ];
  const found = [
    ...read('cardmarket', row.cm_value, row.cm_day, row.cm_flags, row.cm_shared),
    ...read('tcgplayer', row.tp_value, row.tp_day, row.tp_flags, row.tp_shared),
  ];
  const best = found.find((f) => f.fresh) ?? found.sort((a, b) => b.day.localeCompare(a.day))[0];
  if (!best) {
    const offer = row.cm_flags?.split(',').includes('offer') || row.tp_flags?.split(',').includes('offer');
    return offer ? { ...NO_PRICE, flags: ['offer'] } : NO_PRICE;
  }
  const flags = [...best.flags];
  if (best.isShared) flags.push('shared');
  if (row.estimate) flags.push('estimate');
  if (daysBetween(best.day, today) > FRESH_DAYS) flags.push('old');
  return { value: best.value, origin: best.origin, day: best.day, flags };
};

interface VariantRow extends PriceRow {
  print_id: number;
  key: string;
  label: string;
  finish: string | null;
  edition: string | null;
  stamp: string | null;
  tell: string | null;
  image: string | null;
  foil: string | null;
  is_default: number;
}

const marks = (list: readonly unknown[]): string => list.map(() => '?').join(',');

/** Prints with variants and current prices, in the order of `ids`. Unknown ids are left out. */
export const readSummaries = (db: Db, ids: readonly number[], userId: number, today: Day): PrintSummary[] => {
  if (ids.length === 0) return [];
  const facts = db
    .prepare(
      `SELECT ${FACT_COLUMNS} FROM cat.print p JOIN cat.card_set s ON s.id = p.set_id WHERE p.id IN (${marks(ids)})`,
    )
    .all(...ids) as FactRow[];
  const variants = new Map<number, VariantInfo[]>();
  const variantRows = db
    .prepare(
      `SELECT v.print_id, v.key, v.label, v.finish, v.edition, v.stamp, v.tell, v.image, v.foil, v.is_default,
         ${PRICE_COLUMNS}
       FROM cat.variant v ${PRICE_JOINS} WHERE v.print_id IN (${marks(ids)}) ORDER BY v.print_id, v.position`,
    )
    .all(...ids) as VariantRow[];
  for (const v of variantRows) {
    const list = variants.get(v.print_id) ?? [];
    list.push({
      key: v.key,
      label: v.label,
      finish: v.finish,
      edition: v.edition,
      stamp: v.stamp,
      tell: v.tell,
      image: v.image,
      foil: v.foil ? (JSON.parse(v.foil) as VariantInfo['foil']) : null,
      isDefault: v.is_default === 1,
      price: priceOf(v, today),
    });
    variants.set(v.print_id, list);
  }
  const keys = facts.map((row) => row.print_key);
  const owned = new Map(
    db
      .prepare(
        `SELECT key, sum(quantity) FROM (
           SELECT print_key AS key, quantity FROM main.entry
           WHERE user_id = ? AND removed_at IS NULL AND print_key IN (${marks(keys)})
           UNION ALL -- entries that still carry the key from before the source renamed it
           SELECT m.new_key, e.quantity FROM cat.moved m CROSS JOIN main.entry e ON e.print_key = m.old_key
           WHERE m.new_key IN (${marks(keys)}) AND e.user_id = ? AND e.removed_at IS NULL
         ) GROUP BY key`,
      )
      .raw()
      .all(userId, ...keys, ...keys, userId) as [string, number][],
  );
  const byId = new Map(
    facts.map((row) => [
      row.print_id,
      {
        ...factsOf(row),
        key: row.print_key,
        langs: row.langs.split(','),
        variants: variants.get(row.print_id) ?? [],
        owned: owned.get(row.print_key) ?? 0,
      },
    ]),
  );
  return ids.flatMap((id) => byId.get(id) ?? []);
};

/** Internal ids for print keys, following keys the source has renamed. Unknown keys are left out. */
export const printIds = (db: Db, keys: readonly string[]): Map<string, number> => {
  const find = db.prepare(
    `SELECT id FROM cat.print WHERE key = :key
     UNION ALL SELECT p.id FROM cat.moved m JOIN cat.print p ON p.key = m.new_key WHERE m.old_key = :key LIMIT 1`,
  );
  const ids = new Map<string, number>();
  for (const key of keys) {
    const id = find.pluck().get({ key }) as number | undefined;
    if (id !== undefined) ids.set(key, id);
  }
  return ids;
};
