import type { ProductType } from './products.ts';

/** Condition scale of Cardmarket for cards, best first. */
export const CONDITIONS = ['MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO'] as const;
export type CardCondition = (typeof CONDITIONS)[number];

/** Conditions of products. Market prices are prices of sealed ones. */
export const PRODUCT_CONDITIONS = ['SEALED', 'DAMAGED', 'OPENED'] as const;
export type ProductCondition = (typeof PRODUCT_CONDITIONS)[number];

export const ALL_CONDITIONS = [...CONDITIONS, ...PRODUCT_CONDITIONS] as const;
export type Condition = CardCondition | ProductCondition;

export const CONDITION_NAMES: Record<Condition, string> = {
  MT: 'Mint',
  NM: 'Near Mint',
  EX: 'Excellent',
  GD: 'Good',
  LP: 'Light Played',
  PL: 'Played',
  PO: 'Poor',
  SEALED: 'Versiegelt',
  DAMAGED: 'Versiegelt mit Schäden',
  OPENED: 'Geöffnet',
};

export const isCondition = (value: unknown): value is Condition => ALL_CONDITIONS.includes(value as Condition);

/** The scale that applies to a card or to a product. */
export const conditionsFor = (product: ProductType | null): readonly Condition[] =>
  product ? PRODUCT_CONDITIONS : CONDITIONS;

/** What is assumed as long as nobody says anything. The setting is about cards, products are bought sealed. */
export const usualCondition = (
  product: ProductType | null,
  { defaultCondition }: { defaultCondition: CardCondition },
): Condition => (product ? 'SEALED' : defaultCondition);

/** Short form for lists: the letters everyone knows for cards, words for products. */
export const conditionText = (condition: Condition): string =>
  (CONDITIONS as readonly Condition[]).includes(condition) ? condition : CONDITION_NAMES[condition];

/** Grading companies offered in the form. Any other name can be typed. */
export const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC', 'PCA', 'AP', 'GSG', 'AOG'] as const;

/** Starting values in percent for the optional deduction per condition. There is no official source for them. */
export const DEFAULT_FACTORS: Record<Condition, number> = {
  ...{ MT: 100, NM: 100, EX: 85, GD: 65, LP: 50, PL: 35, PO: 20 },
  ...{ SEALED: 100, DAMAGED: 80, OPENED: 100 },
};
