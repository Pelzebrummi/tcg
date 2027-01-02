import { SourceError } from '#server/net.ts';
import type { Day } from '#shared/days.ts';
import { type Cents, centsOf } from '#shared/money.ts';
import type { SourceIo } from '../types.ts';

export interface TcgGroup {
  id: number;
  name: string;
  /** Abbreviation such as OP01. Often missing, and not always the printed code. */
  code: string | null;
  released: Day | null;
  /** When TCGplayer last changed something in it. */
  changed: Date | null;
}

export interface TcgProduct {
  id: number;
  /** Card name with TCGplayer's additions, for example "Neon Courier (Epic)". */
  name: string;
  hasImage: boolean;
  /** Printed facts by TCGplayer's field name: Number, Rarity, Color ... Sealed products have no Number. */
  attributes: ReadonlyMap<string, string>;
  /** Published finishes; empty while TCGplayer has no offers. */
  finishes: TcgFinish[];
}

export type TcgItem = Omit<TcgProduct, 'finishes'>;

export interface TcgFinish {
  /** Name of the finish, for example Foil. Belongs into PriceRef.tcgplayer.sub. */
  sub: string;
  /** Market price in US cents. */
  usd: Cents | null;
}

export interface TcgcsvClient {
  /** Time of the last daily update. */
  version(): Promise<string>;
  groups(): Promise<TcgGroup[]>;
  /** Everything sold under a group, sealed products included. Two requests. */
  products(group: number): Promise<TcgProduct[]>;
  /** The same without prices. One request, or none when nothing has changed since the last one. */
  items(group: TcgGroup): Promise<TcgItem[]>;
}

interface RawGroup {
  groupId: number;
  name: string;
  abbreviation?: string | null;
  publishedOn?: string;
  modifiedOn?: string;
}
interface RawProduct {
  productId: number;
  name: string;
  imageCount?: number;
  extendedData?: { name: string; value: string }[];
}
interface RawPrice {
  productId: number;
  marketPrice: number | null;
  subTypeName: string;
}

const HOST = 'https://tcgcsv.com';

/** The source names no time zone. Whoever compares it with a clock has to allow for that. */
const timeOf = (text: string | undefined): Date | null => {
  const time = Date.parse(`${text}Z`);
  return Number.isNaN(time) ? null : new Date(time);
};

/** Cards and dollar prices of one TCGplayer category from tcgcsv.com. All categories: tcgcsv.com/tcgplayer/categories */
export const tcgcsvClient = (io: Pick<SourceIo, 'text' | 'json'>, category: number): TcgcsvClient => {
  const list = async <T>(path: string, ...changed: [Date | null] | []): Promise<T[]> => {
    const url = `${HOST}/tcgplayer/${category}/${path}`;
    const answer = await io.json<{ success?: boolean; results?: T[] } | null>(url, ...changed);
    if (answer?.success !== true || !Array.isArray(answer.results)) {
      throw new Error('tcgcsv.com hat eine unvollständige Antwort geliefert.');
    }
    return answer.results;
  };
  const itemOf = (product: RawProduct): TcgItem => ({
    id: product.productId,
    name: product.name,
    hasImage: (product.imageCount ?? 0) > 0,
    attributes: new Map(product.extendedData?.map(({ name, value }) => [name, value])),
  });

  return {
    version: async () => (await io.text(`${HOST}/last-updated.txt`)).trim(),

    groups: async () =>
      (await list<RawGroup>('groups')).map((group) => ({
        id: group.groupId,
        name: group.name,
        code: group.abbreviation || null,
        // Groups without a release day carry the time of the last update, so they would look new every day.
        released: /^(\d{4}-\d{2}-\d{2})T00:00:00$/.exec(group.publishedOn ?? '')?.[1] ?? null,
        changed: timeOf(group.modifiedOn),
      })),

    items: async (group) => {
      try {
        return (await list<RawProduct>(`${group.id}/products`, group.changed)).map(itemOf);
      } catch (error) {
        // A group that has just been emptied or dropped.
        if (error instanceof SourceError && error.status === 404) return [];
        throw error;
      }
    },

    products: async (group) => {
      const products = await list<RawProduct>(`${group}/products`);
      const prices = Map.groupBy(await list<RawPrice>(`${group}/prices`), (price) => price.productId);
      return products.map((product) => ({
        ...itemOf(product),
        finishes: (prices.get(product.productId) ?? []).map((price) => ({
          sub: price.subTypeName,
          usd: centsOf(price.marketPrice),
        })),
      }));
    },
  };
};
