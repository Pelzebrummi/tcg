import { PRODUCT_NAMES, type ProductType } from '#shared/products.ts';
import { fold } from '#shared/text.ts';
import type { PriceRef, VariantInput } from '../types.ts';
import type { TcgItem } from './tcgcsv.ts';

/** The end of Cardmarket's category, which starts with the name of the game: "Pokémon Elite Trainer Boxes". */
const CATEGORIES: [RegExp, ProductType | null][] = [
  [/\bcoins?$|\blots?$/i, null],
  [/\belite trainer boxes$/i, 'etb'],
  [/\bbox sets?$/i, 'box'],
  // What is left of "… Set" is every card of a set as singles.
  [/\bset$/i, null],
  [/\bdisplay$|\bbooster boxes$/i, 'display'],
  [/\bboosters?$/i, 'booster'],
  [/\bdecks?$|\btrainer kits?$/i, 'deck'],
  [/\btins?$/i, 'tin'],
  [/\bblisters?$/i, 'blister'],
];

/** For names without a category, or with one nobody knows. */
const NAMES: [RegExp, ProductType][] = [
  [/\bbooster box\b/i, 'display'],
  [/\bbooster bundle\b/i, 'bundle'],
  [/\bblister\b/i, 'blister'],
  [/\btin\b/i, 'tin'],
  [/\bdeck\b/i, 'deck'],
  [/\bbooster\b|\bpack\b/i, 'booster'],
  [/\bbox\b|\bkit\b|\bcollection\b/i, 'box'],
];

/**
 * The kind of a product, null for what is not one: coins, lots and sets of singles. The name decides where it is clear,
 * because Cardmarket has boxes, their cases and booster bundles in one category. A "Pencil Case" and a "Case File" are
 * no cases.
 */
export const productType = (category: string, name: string): ProductType | null => {
  const known = CATEGORIES.find(([end]) => end.test(category));
  if (known?.[1] === null) return null;
  const plain = name.replace(/\([^)]*\)/g, ' ').trim();
  const type = known?.[1] ?? NAMES.find(([part]) => part.test(plain))?.[1] ?? 'other';
  if (/\b(box|booster|bundle|blister|tin|pack|deck|display|kit) case$/i.test(plain)) return 'case';
  if (/\bdisplay(?=$|:)/i.test(plain)) return 'display';
  if (/\belite trainer box\b/i.test(plain)) return 'etb';
  if (type === 'display' && /\bbooster bundle\b/i.test(plain)) return 'bundle';
  return type;
};

const WORDS: Record<ProductType, string[]> = {
  display: ['Display', 'Booster Box', 'Boosterbox'],
  booster: ['Booster Pack', 'Boosterpack'],
  bundle: ['Booster Bundle', 'Boosterbundle'],
  etb: ['ETB', 'TTB', 'Elite Trainer Box', 'Top-Trainer-Box', 'Trainerbox'],
  blister: ['Blister'],
  tin: ['Tin-Box'],
  box: ['Box', 'Kollektion'],
  deck: ['Deck'],
  case: ['Case'],
  other: [],
};

/** What people call such a product, whatever language its name is in. Belongs into PrintInput.aka. */
export const searchWords = (type: ProductType): string[] => WORDS[type];

/** The only variant of a product. Its conditions are what tells pieces apart. */
export const productVariant = (type: ProductType, price: PriceRef): VariantInput => ({
  key: 'product',
  label: PRODUCT_NAMES[type],
  price,
});

/** Says the same in the words of one shop. Every pattern stands between spaces, in this order. */
const SAME: [RegExp, string][] = [
  [/ pokemon center /g, ' pokemoncenter '],
  [/ \d+ (booster box|elite trainer box|booster bundle|sleeved booster) case /g, ' $1 case '],
  [/ booster box 18 boosters /g, ' half booster box '],
  [/ (?:single|1) pack blister | single blister(?: pack)? | stage 1 blister /g, ' 1pack blister '],
  [/ (\d) pack blister /g, ' $1pack blister '],
  [/ blister pack /g, ' blister '],
  [/ booster pack /g, ' booster '],
  [/ build and battle stadium box /g, ' build and battle stadium '],
  [/ tins /g, ' tin '],
  [/ decks /g, ' deck '],
  [/ collectors pin /g, ' pin '],
  // Mega evolutions: MBlaziken EX, M Blaziken EX, Mega Blaziken EX.
  [/ m(?:ega)? ([a-z]+) ex /g, ' m$1 ex '],
];
const IDLE = new Set('exclusive tcg the and of a pokemon vol pack packs edition english'.split(' '));

/** What a name says, whatever the order. Empty when it says nothing. */
const keyOf = (name: string, idle: ReadonlySet<string> = new Set()): string => {
  const plain = ` ${fold(name)
    .replace(/['"“”]/g, '')
    .replaceAll('&', ' and ')
    .replace(/[^a-z0-9.]+/g, ' ')} `;
  const words = SAME.reduce((text, [from, to]) => text.replace(from, to), plain).split(' ');
  return [...new Set(words)]
    .filter((word) => word && !IDLE.has(word) && !idle.has(word))
    .sort()
    .join(' ');
};

/**
 * The same products at TCGplayer, by Cardmarket's id. They share no number, only the words of their names, so a pair
 * counts only when neither side has a second candidate: no picture is better than the one of another box. Names that
 * say the same come first, then names that do so without the words in `setNames`, which one of the shops leaves out.
 */
export const pairOffers = <Offer extends TcgItem>(
  products: readonly { id: number; name: string }[],
  offers: readonly Offer[],
  setNames: readonly string[],
): Map<number, Offer> => {
  const pairs = new Map<number, Offer>();
  const taken = new Set<Offer>();
  const idle = new Set(setNames.flatMap((name) => keyOf(name).split(' ')));
  for (const key of [keyOf, (name: string) => keyOf(name, idle)]) {
    const open = products.filter(({ id }) => !pairs.has(id));
    const free = Map.groupBy(
      offers.filter((offer) => !taken.has(offer)),
      ({ name }) => key(name),
    );
    for (const [words, [product, second]] of Map.groupBy(open, ({ name }) => key(name))) {
      const [offer, other] = free.get(words) ?? [];
      if (!words || !product || second || !offer || other) continue;
      pairs.set(product.id, offer);
      taken.add(offer);
    }
  }
  return pairs;
};
