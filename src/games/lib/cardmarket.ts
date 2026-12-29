import { type Cents, centsOf } from '#shared/money.ts';
import { marketValue, type RawPrice } from '#shared/valuation.ts';
import type { PriceConfig, SourceIo } from '../types.ts';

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
