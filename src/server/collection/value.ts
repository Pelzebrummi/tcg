import type { Settings } from '#shared/api.ts';
import type { CardFacts, PriceInfo } from '#shared/card.ts';
import type { Day } from '#shared/days.ts';
import { hasMarketPrice, reduce, shareOf } from '#shared/valuation.ts';
import {
  FACT_COLUMNS,
  type FactRow,
  factsOf,
  NO_PRICE,
  PRICE_COLUMNS,
  PRICE_JOINS,
  type PriceRow,
  priceOf,
} from '../catalog/read.ts';
import type { Db } from '../db/open.ts';
import type { EntryRow } from './entries.ts';

/** How something has been without a break, and the first day (as a number) of that. */
export interface Basis {
  key: string;
  since: number;
  /** How it was until the day it changed. */
  before?: Basis;
}

/** Content of entry.facts. */
export interface StoredFacts extends CardFacts {
  /** Label of the variant. */
  variant: string;
  finish: string | null;
  edition: string | null;
  /** Last known catalogue price of this variant, before any deduction. */
  market: PriceInfo | null;
  /** What the figures in entry_day are based on. */
  basis: Basis | null;
  /** The part of it that is up to the owner. */
  piece: Basis | null;
}

/** Other facts for an entry that keeps its past: they know what the values recorded so far are based on. */
export const withPast = (facts: string, current: string): string => {
  const { basis, piece } = JSON.parse(current) as StoredFacts;
  return JSON.stringify({ ...(JSON.parse(facts) as StoredFacts), basis, piece } satisfies StoredFacts);
};

/** Published product a price came from. */
export interface Product {
  source: 'cardmarket' | 'tcgplayer';
  product: number;
  sub: string;
}

export interface ValuedEntry {
  entry: EntryRow;
  /** Current name of the print in the catalogue, else the stored one. */
  printKey: string;
  card: CardFacts;
  variant: string;
  finish: string | null;
  edition: string | null;
  market: PriceInfo | null;
  /** What one piece counts in the collection. */
  price: PriceInfo;
  /** Share of the market value that counts, in percent. */
  percent: number;
  /** Changes whenever values before and after are not comparable. */
  basisKey: string;
  storedBasis: Basis | null;
  /** Changes only when the owner does something: another card or variant, a deduction, a price of their own. */
  pieceKey: string;
  storedPiece: Basis | null;
  /** Null when the price does not come from the current catalogue. */
  product: Product | null;
}

interface LiveRow extends FactRow, PriceRow {
  entry_id: number;
  variant_label: string | null;
  variant_finish: string | null;
  variant_edition: string | null;
  variant_image: string | null;
  cm_product: number | null;
  cm_sub: string | null;
  tcg_product: number | null;
  tcg_sub: string | null;
}

const readLive = (db: Db, entries: readonly EntryRow[]): Map<number, LiveRow> => {
  // CROSS JOIN fixes the order: from the entries to their prints.
  const rows = db
    .prepare(
      `SELECT e.id AS entry_id, ${FACT_COLUMNS}, ${PRICE_COLUMNS}, v.label AS variant_label,
         v.finish AS variant_finish, v.edition AS variant_edition, v.image AS variant_image,
         v.cm_product, v.cm_sub, v.tcg_product, v.tcg_sub
       FROM json_each(?) wanted
       CROSS JOIN main.entry e ON e.id = wanted.value
       CROSS JOIN cat.print p ON p.id = coalesce(
         (SELECT id FROM cat.print WHERE key = e.print_key),
         (SELECT n.id FROM cat.moved m JOIN cat.print n ON n.key = m.new_key WHERE m.old_key = e.print_key))
       JOIN cat.card_set s ON s.id = p.set_id
       LEFT JOIN cat.variant v ON v.print_id = p.id AND v.key = e.variant_key
       ${PRICE_JOINS}`,
    )
    .all(JSON.stringify(entries.map((entry) => entry.id))) as LiveRow[];
  return new Map(rows.map((row) => [row.entry_id, row]));
};

const productOf = (live: LiveRow, price: PriceInfo): Product | null => {
  if (price.origin === 'cardmarket' && live.cm_product !== null)
    return { source: 'cardmarket', product: live.cm_product, sub: live.cm_sub ?? '' };
  if (price.origin === 'tcgplayer' && live.tcg_product !== null)
    return { source: 'tcgplayer', product: live.tcg_product, sub: live.tcg_sub ?? '' };
  return null;
};

/** Names what a value is based on. Without a product it is the last known one, which still has the basis it had then. */
const basisOf = (piece: string, product: Product | null, stored: Basis | null): string => {
  if (product) return `${piece}|${product.source}|${product.product}|${product.sub}`;
  return stored?.key.startsWith(`${piece}|`) ? stored.key : piece;
};

/** Joins entries as stored with the current catalogue and determines what one piece of each is worth. */
export const valueEntries = (
  db: Db,
  entries: readonly EntryRow[],
  factors: Settings['factors'],
  today: Day,
): ValuedEntry[] => {
  const liveRows = readLive(db, entries);
  return entries.map((entry) => {
    const facts = JSON.parse(entry.facts) as StoredFacts;
    const { variant, finish, edition, market: stored, basis, piece: storedPiece, ...storedCard } = facts;
    const live = liveRows.get(entry.id);
    const known = live !== undefined && live.variant_label !== null;
    const current = live && known ? priceOf(live, today) : NO_PRICE;
    const market = current.value !== null ? current : (stored ?? null);
    const sells = hasMarketPrice(entry.condition);

    const percent = shareOf({ ...entry, ownPrice: entry.own_price }, factors);
    const printKey = live?.print_key ?? entry.print_key;
    let price: PriceInfo;
    if (entry.own_price !== null) {
      price = { value: entry.own_price, origin: 'own', day: entry.own_price_day, flags: [] };
    } else if (!sells) {
      price = NO_PRICE;
    } else if (market?.value != null) {
      const flags = market === current ? market.flags : [...new Set([...market.flags, 'old' as const])];
      price = { ...market, value: reduce(market.value, percent), flags };
      if (percent < 100) price.full = market.value;
    } else {
      price = current;
    }
    const product = live && sells && market === current && entry.own_price === null ? productOf(live, current) : null;
    const piece = `${printKey}|${entry.variant_key}|${sells ? percent : 'opened'}`;
    return {
      entry,
      printKey,
      card: live
        ? { ...factsOf(live), lang: entry.lang, image: live.variant_image ?? live.image }
        : // Facts stored before there were products are those of a card.
          { ...storedCard, product: storedCard.product ?? null, lang: entry.lang },
      variant: known ? live.variant_label! : variant,
      finish: known ? live.variant_finish : finish,
      edition: known ? live.variant_edition : edition,
      market,
      price,
      percent,
      basisKey: entry.own_price !== null ? 'own' : basisOf(piece, product, basis ?? null),
      storedBasis: basis ?? null,
      pieceKey: entry.own_price !== null ? 'own' : piece,
      storedPiece: storedPiece ?? null,
      product,
    };
  });
};
