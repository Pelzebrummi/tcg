import { type CmProduct, checkValue } from './cardmarket.ts';
import { comparableName, splitAdditions } from './names.ts';
import type { TcgProduct } from './tcgcsv.ts';

export interface LikelyExpansion {
  /** Number of the set at Cardmarket. */
  expansion: number;
  products: number;
  /** Part of all card names that both sides have, from 0 to 1. */
  share: number;
  /** By which factor euro and dollar prices of a card typically differ. Null without prices. */
  factor: number | null;
  /** One product of it. Cardmarket's files do not name the expansion, but the page of a product does. */
  example: number;
}

/** Expansions this close to the best share are the same set: its languages differ by single cards only. */
const SAME = 0.1;

const byName = <T extends { name: string }>(list: readonly T[]) =>
  Map.groupBy(list, ({ name }) => comparableName(splitAdditions(name).name));

const typicalFactor = (
  cards: ReadonlyMap<string, TcgProduct[]>,
  products: ReadonlyMap<string, CmProduct[]>,
): number | null => {
  const factors: number[] = [];
  for (const [name, own] of cards) {
    const theirs = products.get(name);
    if (theirs?.length !== own.length) continue;
    const dollars = own.map((card) => card.finishes[0]?.usd ?? null).filter((usd) => usd !== null);
    const euros = theirs.map(checkValue).filter((value) => value !== null);
    if (dollars.length < own.length || euros.length < own.length) continue;
    // Which product is which is not known yet, so the cheapest is compared with the cheapest and so on.
    euros.sort((a, b) => a - b);
    for (const [i, usd] of dollars.sort((a, b) => a - b).entries()) {
      factors.push(Math.exp(Math.abs(Math.log(euros[i]! / usd))));
    }
  }
  return factors.sort((a, b) => a - b)[factors.length >> 1] ?? null;
};

/**
 * Finds out which expansion of Cardmarket contains the cards of a set, best first. English and Japanese cards are
 * expansions of their own with the same names, and only the prices show which one TCGplayer sells.
 */
export const likelyExpansions = (cards: readonly TcgProduct[], market: readonly CmProduct[]): LikelyExpansion[] => {
  const wanted = byName(cards);
  const names = new Set(wanted.keys());
  const found = [...Map.groupBy(market, (product) => product.expansion)]
    .map(([expansion, list]): LikelyExpansion => {
      const products = byName(list);
      const share = names.intersection(products).size / names.union(products).size;
      const factor = typicalFactor(wanted, products);
      return { expansion, products: list.length, share, factor, example: list[0]!.id };
    })
    .filter(({ share }) => share > 0)
    .sort((a, b) => b.share - a.share)
    .slice(0, 5);
  const isSameSet = ({ share }: LikelyExpansion) => found[0]!.share - share <= SAME;
  const [same, others] = [found.filter(isSameSet), found.filter((expansion) => !isSameSet(expansion))];
  return [...same.sort((a, b) => (a.factor ?? Infinity) - (b.factor ?? Infinity)), ...others];
};
