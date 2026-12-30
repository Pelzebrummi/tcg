import { cardmarketSingles, inSecondColumn } from '../lib/cardmarket.ts';
import type { PriceConfig, PriceRef, SourceIo } from '../types.ts';
import type { MarketplaceCard, RawCard, RawVariant } from './dataset.ts';
import { isAround } from './labels.ts';

export const CARDMARKET = { game: 6, alt: '-holo' } as const satisfies PriceConfig['cardmarket'];

/** The dataset's codes for the price rows of TCGplayer, as tcgcsv.com spells them. */
const SUBTYPES: Record<string, string> = {
  normal: 'Normal',
  holofoil: 'Holofoil',
  'reverse-holofoil': 'Reverse Holofoil',
  '1st-edition': '1st Edition',
  unlimited: 'Unlimited',
  '1st-edition-holofoil': '1st Edition Holofoil',
  'unlimited-holofoil': 'Unlimited Holofoil',
};

/** Decides whether the figures of a product that only one variant uses are in the reverse holo columns. */
export type ColumnChoice = (product: number, aroundThePicture: boolean) => boolean;

/** Looks at today's prices, because some products have all their sales in the column nobody would expect. */
export const columnChoice = async (io: SourceIo): Promise<ColumnChoice> => {
  try {
    const decided = new Map<number, boolean>();
    for (const product of await cardmarketSingles(io, CARDMARKET)) {
      const column = inSecondColumn(product, false);
      if (column === inSecondColumn(product, true)) decided.set(product.id, column);
    }
    return (product, around) => decided.get(product) ?? around;
  } catch (error) {
    if (io.signal.aborted) throw error;
    io.note('Die Preisdatei von Cardmarket war nicht erreichbar. Bei einzelnen Holo-Karten kann ein Preis fehlen.');
    return (_, around) => around;
  }
};

/** What two variants must have in common to have the same price. */
type Look = Pick<RawVariant, 'finish' | 'edition' | 'stamp' | 'material' | 'errorState'>;

const sameKind = (a: Look, b: Look): boolean =>
  a.finish === b.finish && a.material === b.material && a.errorState === b.errorState;

const listed = (v: RawVariant, market: MarketplaceCard | undefined): PriceRef | null => {
  const { cardmarket, tcgplayer } = market?.variants?.[v.id] ?? {};
  const sub = tcgplayer && SUBTYPES[tcgplayer.subtype];
  if (!cardmarket && !sub) return null;
  return {
    ...(cardmarket && {
      cardmarket: { product: cardmarket.product, alt: cardmarket.reverseHolo === true || isAround(v) },
    }),
    ...(sub && { tcgplayer: { product: tcgplayer.product, sub } }),
  };
};

/**
 * The prices the dataset names for a card, one entry per variant. Where it names a product for the card but not for
 * a variant, the variant gets it if there is only one way to read that.
 */
export const ownPrices = (
  card: RawCard,
  market: MarketplaceCard | undefined,
  column: ColumnChoice,
): (PriceRef | null)[] => {
  const refs = card.variants.map((v) => listed(v, market));
  const uses = (product: number) => refs.filter((ref) => ref?.cardmarket?.product === product).length;

  const [product, another] = market?.cardmarket ?? [];
  if (product !== undefined && another === undefined) {
    const unused = uses(product) === 0;
    const hasReverse = card.variants.some((v) => v.finish === 'reverse_holo');
    card.variants.forEach((v, i) => {
      const ref = refs[i];
      if (ref?.cardmarket) return;
      const missing = unused && (v.id === card.defaultVariant || v.finish === 'reverse_holo');
      // Early sets of the ex era: the reverse holo carries the energy symbol and shares the product of the normal card.
      const symbol = v.finish === 'energy_symbol' && !hasReverse && ref?.tcgplayer?.sub === 'Reverse Holofoil';
      if (missing || symbol) refs[i] = { ...ref, cardmarket: { product, alt: isAround(v) } };
    });
  }

  // Some holo rares: the dataset links only the reverse holo, whose product also has the usual version, in the first column.
  const at = card.variants.findIndex((v) => v.id === card.defaultVariant);
  const usual = card.variants[at];
  const shared = refs.find((ref, i) => {
    const { finish, stamp, edition } = card.variants[i]!;
    return finish === 'reverse_holo' && stamp === usual?.stamp && edition === usual?.edition && ref?.cardmarket;
  })?.cardmarket?.product;
  if (usual && shared !== undefined && uses(shared) === 1 && !isAround(usual) && !refs[at]?.cardmarket)
    refs[at] = { ...refs[at], cardmarket: { product: shared, alt: false } };

  // The same card with another code printed on it is the same product.
  card.variants.forEach((v, i) => {
    if (refs[i] || v.serialCode === undefined) return;
    const twin = card.variants.findIndex(
      (other, at) => refs[at] && sameKind(v, other) && v.stamp === other.stamp && v.edition === other.edition,
    );
    refs[i] = refs[twin] ?? null;
  });

  return refs.map((ref) =>
    ref?.cardmarket && uses(ref.cardmarket.product) === 1
      ? { ...ref, cardmarket: { ...ref.cardmarket, alt: column(ref.cardmarket.product, ref.cardmarket.alt) } }
      : ref,
  );
};

/** A card other languages can borrow from. */
export interface Lender {
  rarity: string | null | undefined;
  variants: { look: Look; isDefault: boolean; ref: PriceRef }[];
}

export const lenderOf = (card: RawCard, refs: readonly (PriceRef | null)[]): Lender => ({
  rarity: card.rarity,
  variants: card.variants.flatMap(({ id, finish, edition, stamp, material, errorState }, i) => {
    const ref = refs[i];
    const look = { finish, edition, stamp, material, errorState };
    return ref ? [{ look, isDefault: id === card.defaultVariant, ref }] : [];
  }),
});

const finishFits = (v: RawVariant, isDefault: boolean, lent: Lender['variants'][number]): boolean =>
  sameKind(v, lent.look) ||
  // Where one side does not know its finish, the standard variants belong together.
  ((v.finish === undefined || lent.look.finish === undefined) &&
    isDefault &&
    lent.isDefault &&
    v.material === lent.look.material &&
    v.errorState === lent.look.errorState);

/**
 * Cardmarket has one product for all western languages, so the English card's product is the right one. TCGplayer
 * sells English cards only, so for another language its figure is an estimate.
 */
export const fillFromEnglish = (
  card: RawCard,
  refs: readonly (PriceRef | null)[],
  english: Lender | undefined,
): (PriceRef | null)[] => {
  const filled = card.variants.map((v, i): PriceRef | null => {
    const own = refs[i] ?? null;
    const lent = english?.variants.find(
      (other) =>
        finishFits(v, v.id === card.defaultVariant, other) &&
        v.stamp === other.look.stamp &&
        v.edition === other.look.edition,
    )?.ref;
    if (!lent) return own;
    const cardmarket = own?.cardmarket ?? lent.cardmarket;
    const tcgplayer = own?.tcgplayer ?? lent.tcgplayer;
    return {
      ...(cardmarket && { cardmarket }),
      ...(tcgplayer && { tcgplayer }),
      ...(!cardmarket && !own?.tcgplayer && { estimate: true }),
    };
  });
  // The first edition of the English Base Set is a print of its own and worth many times as much. In the other
  // languages it looks like the later print, and Cardmarket has one product for both.
  return filled.map((ref, i) => {
    const v = card.variants[i]!;
    if (v.edition !== 'first_edition' || ref?.cardmarket) return ref;
    const later = card.variants.findIndex((o) => o.edition === 'unlimited' && sameKind(v, o) && v.stamp === o.stamp);
    const cardmarket = filled[later]?.cardmarket;
    return cardmarket ? { cardmarket } : ref;
  });
};

/** Cards of these tiers often have no rarity mark in other languages. */
const LOW = new Set(['common', 'uncommon']);

/** The same picture may exist as a common card and as a chase card, with prices a hundred times apart. */
const rarityFits = (a: Lender['rarity'], b: Lender['rarity'], tierOf: (rarity: string) => string | undefined) => {
  if (a === undefined || b === undefined || a === b) return true;
  if (a === null || b === null) return LOW.has(tierOf(a ?? b ?? '') ?? '');
  const tier = tierOf(a);
  return tier !== undefined && tier === tierOf(b);
};

const EDITION_ORDER = [undefined, 'unlimited', 'first_edition'];

/** Asian languages without products of their own: the Japanese card gives an idea of the value. */
export const estimateFromJapanese = (
  card: RawCard,
  refs: readonly (PriceRef | null)[],
  japanese: Lender | undefined,
  /** The set is the Japanese one in another language, so a logo on every Japanese card is not a difference. */
  sameSet: boolean,
  tierOf: (rarity: string) => string | undefined,
): (PriceRef | null)[] => {
  if (!japanese || !rarityFits(card.rarity, japanese.rarity, tierOf)) return [...refs];
  return card.variants.map((v, i) => {
    const own = refs[i];
    if (own) return own;
    const fitting = japanese.variants.filter(
      (other) =>
        finishFits(v, v.id === card.defaultVariant, other) &&
        (v.stamp === other.look.stamp || (sameSet && v.stamp === undefined)),
    );
    const rank = ({ look }: Lender['variants'][number]) =>
      (look.stamp === v.stamp ? 0 : 10) +
      (look.edition === v.edition ? 0 : 1 + ((EDITION_ORDER.indexOf(look.edition) + 5) % 5));
    const best = fitting.sort((a, b) => rank(a) - rank(b))[0];
    return best ? { ...best.ref, estimate: true } : null;
  });
};
