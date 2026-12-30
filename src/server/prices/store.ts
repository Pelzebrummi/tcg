import { type Day, dayNumber } from '#shared/days.ts';
import type { Cents } from '#shared/money.ts';
import { HISTORY_FROM, holdBack, marketValue, type RawPrice } from '#shared/valuation.ts';
import type { Db } from '../db/open.ts';

export type PriceSource = 'cardmarket' | 'tcgplayer';

/** Published figures of one finish of one product in euro cents. */
export interface PublishedRow {
  product: number;
  /** cardmarket: '' or 'alt'; tcgplayer: name of the subtype. */
  sub: string;
  raw: RawPrice;
}

/** The history leaves out what is not noticeable, so that it stays small. */
export const isNoticeable = (value: Cents, last: Cents): boolean => Math.abs(value - last) * 100 > last;

/** Stores the prices of a day. The caller wraps it in a transaction. */
export const writePrices = (db: Db, source: PriceSource, day: Day, rows: Iterable<PublishedRow>): void => {
  const previous = db.prepare('SELECT value, value_day AS day FROM price WHERE source = ? AND product = ? AND sub = ?');
  const store = db.prepare(
    `INSERT OR REPLACE INTO price (source, product, sub, day, trend, avg7, avg30, avg, low, value, value_day, flags)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const lastRecorded = db
    .prepare('SELECT value FROM price_day WHERE source = ? AND product = ? AND sub = ? ORDER BY day DESC LIMIT 1')
    .pluck();
  const record = db.prepare(
    'INSERT OR REPLACE INTO price_day (source, product, sub, day, value) VALUES (?, ?, ?, ?, ?)',
  );
  const number = dayNumber(day);

  for (const { product, sub, raw } of rows) {
    const { trend, avg7, avg30, avg, low } = raw;
    const row = previous.get(source, product, sub) as { value: Cents | null; day: Day | null } | undefined;
    if (!row && trend === null && avg7 === null && avg30 === null && avg === null && low === null) continue;
    const before = row && row.value !== null && row.day !== null ? { value: row.value, day: row.day } : null;
    const next = holdBack(before, marketValue(raw), day);
    const confirmed = next.value !== null && !next.flags.includes('held');
    const value = confirmed ? next.value : (before?.value ?? null);
    const valueDay = confirmed ? day : (before?.day ?? null);
    store.run(source, product, sub, day, trend, avg7, avg30, avg, low, value, valueDay, next.flags.join(','));

    if (!confirmed || value === null) continue;
    const last = lastRecorded.get(source, product, sub) as Cents | undefined;
    if ((last === undefined || isNoticeable(value, last)) && (value >= HISTORY_FROM || (last ?? 0) >= HISTORY_FROM)) {
      record.run(source, product, sub, number, value);
    }
  }
};
