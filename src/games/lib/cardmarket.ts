import { createHash } from 'node:crypto';
import { type Cents, centsOf } from '#shared/money.ts';
import type { ProductType } from '#shared/products.ts';
import { marketValue, type RawPrice } from '#shared/valuation.ts';
import type { PriceConfig, SourceIo } from '../types.ts';
import { productType } from './sealed.ts';

export interface CmProduct {
  id: number;
  /** English card name. The file has no number, set name, rarity or language. */
  name: string;
  /** Number of the set at Cardmarket. */
  expansion: number;
  /** Published prices of both column sets of the price file. */
  plain: RawPrice;
  alt: RawPrice;
}

export interface SealedProduct {
  id: number;
  /** English. One product stands for every language it is sold in. */
  name: string;
  type: ProductType;
  /** Number of the set at Cardmarket, as for single cards. */
  expansion: number;
}

const HOST = 'https://downloads.s3.cardmarket.com/productCatalog';

const read = async <T>(io: Pick<SourceIo, 'json'>, path: string, field: string, label: string): Promise<T[]> => {
  const file = await io.json<Record<string, unknown> | null>(`${HOST}/${path}`);
  const rows = file?.[field];
  if (file?.version !== 1 || !Array.isArray(rows))
    throw new Error(`${label} von Cardmarket hat ein unerwartetes Format.`);
  if (rows.length === 0) throw new Error(`${label} von Cardmarket ist leer.`);
  return rows;
};

/** All single cards of a game with today's prices, from Cardmarket's public files. Two requests. */
export const cardmarketSingles = async (
  io: Pick<SourceIo, 'json'>,
  { game, alt }: NonNullable<PriceConfig['cardmarket']>,
): Promise<CmProduct[]> => {
  const products = await read<{ idProduct: number; name: string; idExpansion: number }>(
    io,
    `productList/products_singles_${game}.json`,
    'products',
    'Die Produktliste',
  );
  const rows = await read<Record<string, number | null>>(
    io,
    `priceGuide/price_guide_${game}.json`,
    'priceGuides',
    'Die Preisdatei',
  );
  const guide = new Map(rows.map((row) => [row.idProduct, row]));
  const columns = (row: Record<string, number | null> | undefined, suffix: string): RawPrice => ({
    trend: centsOf(row?.[`trend${suffix}`]),
    avg7: centsOf(row?.[`avg7${suffix}`]),
    avg30: centsOf(row?.[`avg30${suffix}`]),
    avg: centsOf(row?.[`avg${suffix}`]),
    low: centsOf(row?.[`low${suffix}`]),
  });
  return products.map(({ idProduct, name, idExpansion }) => ({
    id: idProduct,
    name,
    expansion: idExpansion,
    plain: columns(guide.get(idProduct), ''),
    alt: columns(guide.get(idProduct), alt),
  }));
};

/** All booster boxes, trainer boxes and the like of a game. One request. Their prices are in the same file as the cards'. */
export const cardmarketSealed = async (io: Pick<SourceIo, 'json'>, game: number): Promise<SealedProduct[]> => {
  const products = await read<{ idProduct: number; name: string; categoryName: string; idExpansion: number }>(
    io,
    `productList/products_nonsingles_${game}.json`,
    'products',
    'Die Liste der versiegelten Produkte',
  );
  return products.flatMap(({ idProduct, name: raw, categoryName, idExpansion }) => {
    const name = raw.replaceAll('""', '"').replace(/\s+/g, ' ').trim();
    const type = productType(categoryName, name);
    return type ? { id: idProduct, name, type, expansion: idExpansion } : [];
  });
};

/** Changes when a product appears, goes, or is called or sorted differently. Belongs into CatalogSource.version. */
export const sealedVersion = (products: readonly SealedProduct[]): string => {
  const rows = products.map(({ id, name, type, expansion }) => [id, name, type, expansion].join('\t')).sort();
  return createHash('sha256').update(rows.join('\n')).digest('hex').slice(0, 16);
};

/**
 * PriceRef.cardmarket.alt for games whose second column set means foil: normally the finish of the print decides.
 * A few products carry their sales in the other column only, and that is then the price of this card.
 */
export const inSecondColumn = (product: CmProduct, foil: boolean): boolean => {
  const plain = marketValue(product.plain).value !== null;
  const alt = marketValue(product.alt).value !== null;
  return plain === alt ? foil : alt;
};

/** What a product costs roughly, whatever its finish. Only for comparing products, never a price to show. */
export const checkValue = ({ plain, alt }: CmProduct): Cents | null =>
  marketValue(alt).value ?? marketValue(plain).value ?? alt.low ?? plain.low;
