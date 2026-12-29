import { createHash } from 'node:crypto';
import type { MarketplaceCard } from './dataset.ts';
import overrideFile from './overrides.json' with { type: 'json' };

// Cardmarket creates the products of a set in the order of the numbers. When a reason says that a product stands
// between two cards, it means that order. A free product is one that no other card has.

const WRONG: Record<string, { from: number; to: number } | undefined> = overrideFile.wrong;
const MISSING: Record<string, { product: number } | undefined> = overrideFile.missing;

/** Changes with the file, so that an app update takes effect without waiting for a new dataset. */
export const OVERRIDES = createHash('sha1').update(JSON.stringify(overrideFile)).digest('hex').slice(0, 8);

/**
 * The marketplace entry of a card with the right product at Cardmarket. Every correction is for one card and one
 * mistake, so it ends when the dataset corrects that card, even if only one of two exchanged cards is.
 */
export const corrected = (key: string, market: MarketplaceCard | undefined): MarketplaceCard | undefined => {
  const products = market?.cardmarket ?? [];
  const missing = MISSING[key];
  if (missing && products.length === 0) return { ...market, cardmarket: [missing.product] };
  const wrong = WRONG[key];
  if (!wrong || products.includes(wrong.to)) return market;
  const right = (product: number) => (product === wrong.from ? wrong.to : product);
  const variants = Object.entries(market?.variants ?? {}).map(([id, { cardmarket, ...rest }]) => [
    id,
    { ...rest, cardmarket: cardmarket && { ...cardmarket, product: right(cardmarket.product) } },
  ]);
  return { cardmarket: products.map(right), variants: Object.fromEntries(variants) };
};
