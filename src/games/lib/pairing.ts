import type { Cents } from '#shared/money.ts';
import type { SourceIo } from '../types.ts';
import { type CmProduct, checkValue } from './cardmarket.ts';
import { comparableName } from './names.ts';

/** One thing Cardmarket has its own product for: a print, or a variant such as a parallel. */
export interface RankedPrint {
  /** priceKey(print key, variant key), so that pairs of the current catalogue are found again. */
  id: string;
  /** As printed. Only for messages. */
  number: string;
  /** Without additions such as "(Epic)". Null for a card that exists but is not described yet. */
  name: string | null;
  /** The higher, the rarer. 0 when the rarity is unknown. */
  rarityRank: number;
  /** Market price at TCGplayer in US cents. It belongs to a number, so it can reveal an exchange. */
  usd: Cents | null;
}

export interface PairResult {
  /** Cardmarket product by print id. */
  pairs: ReadonlyMap<string, number>;
  /** German explanation when prints were left without a product. */
  problem: string | null;
}

interface Pair {
  print: RankedPrint;
  product: CmProduct;
  fixed: boolean;
}

/** Pairs of the current catalogue, for the third argument of pairByRank. */
export const knownPairs = (io: SourceIo): Map<string, number> => {
  const known = new Map<string, number>();
  for (const [id, { cardmarket }] of io.previousPrices()) if (cardmarket) known.set(id, cardmarket.product);
  return known;
};

/** Differences below this factor say nothing, because the European and the American market differ that much. */
const CLEAR = 2;

/** Whether the published prices of two cards of the same name confirm which is which. */
const judge = (a: Pair, b: Pair): 'fits' | 'swapped' | 'open' => {
  const [low, high] = a.print.rarityRank <= b.print.rarityRank ? [a, b] : [b, a];
  const [lowEur, highEur] = [checkValue(low.product), checkValue(high.product)];
  const [lowUsd, highUsd] = [low.print.usd, high.print.usd];
  const dollars = lowUsd !== null && highUsd !== null;
  const unknown = low.print.rarityRank === 0;
  if (unknown || low.print.rarityRank === high.print.rarityRank) {
    if (!dollars || lowEur === null || highEur === null) return unknown ? 'open' : 'fits';
    const opposite =
      (lowUsd >= highUsd * CLEAR && highEur >= lowEur * CLEAR) ||
      (highUsd >= lowUsd * CLEAR && lowEur >= highEur * CLEAR);
    return opposite ? 'swapped' : 'fits';
  }
  if (lowEur === null || highEur === null) return 'open';
  if (highEur >= lowEur || (dollars && highUsd < lowUsd)) return 'fits';
  return 'swapped';
};

/**
 * Finds the Cardmarket product of every print of one expansion. Cardmarket's files contain no collector numbers, but
 * within an expansion the products were created in the order of the numbers.
 *
 * `prints` must be complete and in printed order. New pairs are accepted only if both sides have the same count, all
 * names agree and no two cards of the same name look swapped; otherwise all new pairs are refused. Pairs in `known`
 * were accepted before and stay as long as the product exists under the same name.
 */
export const pairByRank = (
  prints: readonly RankedPrint[],
  products: readonly CmProduct[],
  known: ReadonlyMap<string, number> = new Map(),
): PairResult => {
  const free = new Map(products.map((product) => [product.id, product]));
  const agrees = (print: RankedPrint, product: CmProduct) =>
    print.name === null || comparableName(print.name) === comparableName(product.name);

  const fixed: Pair[] = [];
  const open: RankedPrint[] = [];
  for (const print of prints) {
    const product = free.get(known.get(print.id) ?? -1);
    if (product && agrees(print, product)) {
      fixed.push({ print, product, fixed: true });
      free.delete(product.id);
    } else open.push(print);
  }
  const result = (pairs: readonly Pair[], problem: string | null): PairResult => ({
    pairs: new Map(pairs.map(({ print, product }) => [print.id, product.id])),
    problem,
  });

  const rest = [...free.values()].sort((a, b) => a.id - b.id);
  if (rest.length !== open.length) {
    const notSoldYet = products.length === 0 && !prints.some((print) => known.has(print.id));
    return result(
      fixed,
      notSoldYet ? null : `Anzahl der Karten bei Cardmarket: ${products.length}, erwartet: ${prints.length}.`,
    );
  }
  const added = open.map((print, i): Pair => ({ print, product: rest[i]!, fixed: false }));
  const wrong = added.find(({ print, product }) => !agrees(print, product));
  if (wrong) {
    const { print, product } = wrong;
    return result(fixed, `Bei Nummer ${print.number} steht dort „${product.name}“ statt „${print.name}“.`);
  }

  const unconfirmed = new Set<Pair>();
  const described = [...fixed, ...added].filter(({ print }) => print.name !== null);
  for (const twins of Map.groupBy(described, ({ product }) => comparableName(product.name)).values()) {
    for (const [i, a] of twins.entries()) {
      for (const b of twins.slice(i + 1)) {
        if (a.fixed && b.fixed) continue;
        const verdict = judge(a, b);
        if (verdict === 'swapped') {
          const numbers = `${a.print.number} und ${b.print.number}`;
          return result(fixed, `Die Preise von „${a.print.name}“ (${numbers}) wirken vertauscht.`);
        }
        if (verdict === 'open') for (const pair of [a, b]) if (!pair.fixed) unconfirmed.add(pair);
      }
    }
  }
  return result(
    [...fixed, ...added.filter((pair) => !unconfirmed.has(pair))],
    unconfirmed.size > 0
      ? `Karten mit gleichem Namen warten noch auf Preise, die ihre Zuordnung bestätigen (Anzahl: ${unconfirmed.size}).`
      : null,
  );
};
