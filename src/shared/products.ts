/** Kinds of sealed products, in the order of lists. A print without one is a card. */
export const PRODUCTS = [
  'display',
  'booster',
  'bundle',
  'etb',
  'blister',
  'tin',
  'box',
  'deck',
  'case',
  'other',
] as const;
export type ProductType = (typeof PRODUCTS)[number];

export const PRODUCT_NAMES: Record<ProductType, string> = {
  display: 'Display',
  booster: 'Booster',
  bundle: 'Boosterbundle',
  etb: 'Top-Trainer-Box',
  blister: 'Blister',
  tin: 'Tin',
  box: 'Box',
  deck: 'Deck',
  case: 'Case',
  other: 'Sonstiges',
};

export const isProductType = (value: unknown): value is ProductType => PRODUCTS.includes(value as ProductType);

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

const ASKING = new Set([
  ...['display', 'displays', 'booster', 'boosters', 'boosterbox', 'boosterpack', 'boosterbundle', 'bundle'],
  ...['etb', 'ttb', 'trainerbox', 'blister', 'tin', 'tins', 'box', 'boxen', 'deck', 'decks', 'case'],
]);
/** Whoever types such a word wants a product. Trainer, Kollektion or Pack are in the names of cards and sets, too. */
export const isProductWord = (word: string): boolean => ASKING.has(word);

/**
 * Takes the place of the number when sorting. Larger than every numberSort of a printed number, and with last digits
 * that none of them has, so that nobody who types a number finds a box.
 */
export const productSort = (type: ProductType): number => 1e13 + 70 + PRODUCTS.indexOf(type);

/** The two things a collection is made of. */
export type Kind = 'card' | 'product';

/** What to call it in a sentence. Facts stored before there were products have no type. */
export const kindWord = ({ product }: { product?: ProductType | null }): 'Karte' | 'Produkt' =>
  product ? 'Produkt' : 'Karte';

/** How many of them, for "Du hast … davon": "eine" card, "eins" of a product, "3" of both. */
export const numberWord = (count: number, { product }: { product?: ProductType | null }): string =>
  count === 1 ? (product ? 'eins' : 'eine') : String(count);
