import type { PriceConfig } from '#games/types.ts';
import type { Day } from '#shared/days.ts';
import { centsOf } from '#shared/money.ts';
import { type Copies, createCopies } from '../jobs/copies.ts';
import type { Work } from '../jobs/work.ts';
import { SourceError } from '../net.ts';
import { dollarsPerEuro } from './ecb.ts';
import { type PublishedRow, writePrices } from './store.ts';

const BASE = 'https://tcgcsv.com/tcgplayer';

interface Group {
  category: number;
  groupId: number;
  /** UTC without a time zone mark. */
  modifiedOn: string;
}
interface DollarRow {
  productId: number;
  subTypeName: string | null;
  marketPrice: number | null;
  lowPrice: number | null;
}

const pricesUrl = (group: Group): string => `${BASE}/${group.category}/${group.groupId}/prices`;

const results = <T>(text: string): T[] => {
  const list = (JSON.parse(text) as { results?: T[] } | null)?.results;
  if (!Array.isArray(list)) throw new SourceError('Die Antwort von tcgcsv.com hat einen unbekannten Aufbau.');
  return list;
};

/**
 * Finds the groups that contain the wanted products. Groups are searched one by one until every product is found.
 * What was read stays on disk, so later runs only search groups that are new or have changed since.
 */
const groupsOf = async (
  groups: Group[],
  wanted: readonly number[],
  copies: Copies,
  search: (group: Group) => Promise<DollarRow[]>,
): Promise<Group[]> => {
  const missing = new Set(wanted);
  const needed: Group[] = [];
  const collect = (group: Group, rows: DollarRow[]) => {
    const found = rows.filter((row) => missing.delete(row.productId));
    if (found.length > 0) needed.push(group);
  };
  const unread: Group[] = [];
  for (const group of groups) {
    const copy = copies.stored(pricesUrl(group));
    if (copy) collect(group, results(copy.text));
    if (!copy || Date.parse(`${group.modifiedOn}Z`) > copy.at.getTime()) unread.push(group);
  }
  for (const group of unread) {
    if (missing.size === 0) break;
    collect(group, await search(group));
  }
  return needed;
};

/**
 * Loads TCGplayer prices from tcgcsv.com and stores them in euro cents. Every group is stored as soon as it is there,
 * so a failure in the middle keeps the rest. Returns the number of products with a value.
 */
export const loadTcgplayer = async (
  work: Work,
  config: NonNullable<PriceConfig['tcgplayer']>,
  wanted: readonly number[],
): Promise<number> => {
  if (config.load === 'missing' && wanted.length === 0) return 0;
  const { db, events } = work;
  events.progress(0.6, 'Dollarpreise werden geladen');
  const rate = await dollarsPerEuro(work);
  const copies = createCopies(work);

  const groups: Group[] = [];
  for (const category of config.categories) {
    const { text } = await copies.read(`${BASE}/${category}/groups`);
    for (const { groupId, modifiedOn } of results<Group>(text)) groups.push({ category, groupId, modifiedOn });
  }

  const euros = (dollars: number | null) => centsOf(dollars === null ? null : dollars / rate);
  let valued = 0;
  const store = (day: Day, rows: DollarRow[]) => {
    const list: PublishedRow[] = rows.map((row) => ({
      product: row.productId,
      sub: row.subTypeName ?? '',
      raw: { trend: euros(row.marketPrice), avg7: null, avg30: null, avg: null, low: euros(row.lowPrice) },
    }));
    valued += list.filter((row) => row.raw.trend !== null).length;
    db.transaction(() => writePrices(db, 'tcgplayer', day, list)).immediate();
  };
  const done = new Set<Group>();
  let gone: SourceError | null = null;
  const load = async (group: Group): Promise<DollarRow[]> => {
    done.add(group);
    events.progress(0.6 + (0.4 * done.size) / groups.length, 'Dollarpreise werden geladen');
    try {
      const { text, day } = await copies.read(pricesUrl(group));
      const rows = results<DollarRow>(text);
      store(day, rows);
      return rows;
    } catch (error) {
      // A group that is listed but has no file must not keep the others from being loaded.
      if (!(error instanceof SourceError) || error.status !== 404) throw error;
      gone = error;
      return [];
    }
  };

  const needed = config.load === 'always' ? groups : await groupsOf(groups, wanted, copies, load);
  for (const group of needed) if (!done.has(group)) await load(group);
  if (gone && valued === 0) throw gone;
  return valued;
};
