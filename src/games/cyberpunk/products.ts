import { searchWords } from '#shared/products.ts';
import type { SealedProduct } from '../lib/cardmarket.ts';
import { pairOffers, productType, productVariant } from '../lib/sealed.ts';
import type { TcgProduct } from '../lib/tcgcsv.ts';
import type { CatalogWriter, SetInput } from '../types.ts';
import overrideFile from './overrides.json' with { type: 'json' };

/** A set that products can belong to. */
export interface Home {
  set: SetInput;
  langs: string[];
  /** Print run as the facet shows it, for example Beta. */
  run: string | null;
  /** Number of the set at Cardmarket. */
  expansion: number | null;
  /** Where TCGplayer lists the set. */
  groups: number[];
  /** Whether the catalogue already has the set, because it has cards. */
  written: boolean;
}

export interface Offer extends TcgProduct {
  /** Id of the TCGplayer group. */
  group: number;
}

const KEY = 'cyberpunk/products';
/** Demo decks and the like, and what belongs to a set nobody has put into the table yet. */
const SPECIAL: Omit<Home, 'written'> = {
  set: { key: KEY, lang: 'en', name: 'Sonderprodukte' },
  langs: ['en'],
  run: null,
  expansion: null,
  groups: [],
};

const HAND_PAIRS = new Map(
  Object.entries(overrideFile.sealed).map(([product, { tcgplayer }]) => [Number(product), tcgplayer]),
);

/** Which offer of TCGplayer is the same product, by Cardmarket's id. */
const pair = (market: readonly SealedProduct[], offers: readonly Offer[]): Map<number, Offer> => {
  const byHand = new Set(HAND_PAIRS.values());
  const pairs = pairOffers(
    market.filter(({ id }) => !HAND_PAIRS.has(id)),
    offers.filter(({ id }) => !byHand.has(id)),
    [],
  );
  for (const { id } of market) {
    const offer = offers.find((other) => other.id === HAND_PAIRS.get(id));
    if (offer) pairs.set(id, offer);
  }
  return pairs;
};

/**
 * Writes the sealed products of both shops. The key is Cardmarket's number, or TCGplayer's as long as only that one
 * sells it. It does not name the set, because products of a new set are there before anybody has sorted them.
 */
export const writeProducts = (
  out: CatalogWriter,
  homes: readonly Home[],
  market: readonly SealedProduct[],
  offers: readonly Offer[],
): void => {
  const pairs = pair(market, offers);
  const taken = new Set(pairs.values());
  const written = new Set(homes.filter((home) => home.written).map(({ set }) => set.key));
  // A name that says nothing may be a card TCGplayer knows nothing else about yet.
  const only = offers.filter((offer) => !taken.has(offer) && productType('', offer.name) !== 'other');
  for (const { product, offer } of [
    ...market.map((product) => ({ product, offer: pairs.get(product.id) })),
    ...only.map((offer) => ({ product: null, offer })),
  ]) {
    const name = product?.name ?? offer!.name;
    const type = product?.type ?? productType('', name);
    if (!type) continue;
    const { set, langs, run } =
      homes.find(({ expansion }) => product && expansion === product.expansion) ??
      homes.find(({ groups }) => offer && groups.includes(offer.group)) ??
      SPECIAL;
    if (!written.has(set.key)) out.set(set);
    written.add(set.key);
    const key = product ? `${KEY}/${product.id}` : `${KEY}/tcg-${offer!.id}`;
    out.print({
      key,
      setKey: set.key,
      product: type,
      langs,
      name,
      aka: searchWords(type),
      image: offer?.hasImage ? String(offer.id) : null,
      attrs: run ? { run } : {},
      refs: { ...(product && { cardmarket: product.id }), ...(offer && { tcgplayer: offer.id }) },
      variants: [
        productVariant(type, {
          ...(product && { cardmarket: { product: product.id, alt: false } }),
          ...(offer && { tcgplayer: { product: offer.id, sub: offer.finishes[0]?.sub ?? 'Normal' } }),
        }),
      ],
    });
    if (product && offer) out.moved(`${KEY}/tcg-${offer.id}`, key);
  }
};
