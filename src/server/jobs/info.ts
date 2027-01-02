import type { Day } from '#shared/days.ts';
import type { Db } from '../db/open.ts';

// What the jobs remember about each game, kept in the table meta of catalog.db. The names resolve in the server
// process (attached as `cat`) as well as in the child process (`main`).

export interface CatalogInfo {
  /** `<revision of the module>/<version of the source>`. Ends with the slash when the import had to leave something out. */
  version: string;
  /** Day of the last import. */
  day: Day;
  /** Day on which the source was last compared. */
  checked: Day;
  notes: string[];
}

export interface PricesInfo {
  /** Day of the prices. */
  day: Day;
  /** Of the last Cardmarket file and how many prices it had; null for games without one. */
  file: { createdAt: string; etag: string | null; prices: number } | null;
  notes: string[];
}

const read = <T>(db: Db, key: string): T | null => {
  const value = db.prepare('SELECT value FROM meta WHERE key = ?').pluck().get(key) as string | undefined;
  return value === undefined ? null : (JSON.parse(value) as T);
};
const write = (db: Db, key: string, value: unknown): void => {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, JSON.stringify(value));
};

// The prefix `catalog:` is known to prepareCatalog, which forgets these rows when it drops the card tables, and
// `prices:` to PRICE_COLUMNS.
export const readCatalogInfo = (db: Db, game: string): CatalogInfo | null => read(db, `catalog:${game}`);
export const writeCatalogInfo = (db: Db, game: string, info: CatalogInfo): void => write(db, `catalog:${game}`, info);

export const readPricesInfo = (db: Db, game: string): PricesInfo | null => read(db, `prices:${game}`);
export const writePricesInfo = (db: Db, game: string, info: PricesInfo): void => write(db, `prices:${game}`, info);
