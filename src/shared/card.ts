import type { Condition } from './conditions.ts';
import type { Day } from './days.ts';
import type { AttrValue } from './game.ts';
import type { Cents } from './money.ts';
import type { ProductType } from './products.ts';
import type { PriceFlag } from './valuation.ts';

export interface SetRef {
  key: string;
  name: string;
  /** German or English name when the printed one differs. */
  nameAlt: string | null;
  /** Printed code, for example POR. */
  code: string | null;
  /** Era or block, for example Mega-Entwicklung. */
  series: string | null;
  released: Day | null;
}

/** Facts about a print: a card of one set in one language, or a sealed product that belongs to the set. */
export interface CardFacts {
  game: string;
  lang: string;
  /** Kind of a sealed product. Null for a card. */
  product: ProductType | null;
  /** As printed. */
  name: string;
  /** Name to list a foreign card by: the German one, else the English one. Null when the printed name says it. */
  nameAlt: string | null;
  /** As printed, for example 012/088. Products have none. */
  number: string | null;
  numberSort: number;
  set: SetRef;
  rarity: string | null;
  /** Higher is rarer. 0 when unknown. */
  rarityRank: number;
  /** Key of GameMeta.categories. */
  category: string | null;
  artist: string | null;
  /** Picture reference for /api/img/<game>/<width>/<image>. */
  image: string | null;
  attrs: Record<string, AttrValue>;
}

export interface PriceInfo {
  /** For one piece. */
  value: Cents | null;
  /** Market price before the deduction for the condition. Only there when something was deducted. */
  full?: Cents;
  origin: 'own' | 'cardmarket' | 'tcgplayer' | null;
  /** Day the figure belongs to. */
  day: Day | null;
  flags: PriceFlag[];
}

export interface VariantInfo {
  /** Unique within the print, for example reverse-holo. */
  key: string;
  /** German label, for example Reverse Holo. */
  label: string;
  finish: string | null;
  edition: string | null;
  stamp: string | null;
  /** How to recognise it on the card. */
  tell: string | null;
  image: string | null;
  foil: { effect: string; mask: string | null } | null;
  isDefault: boolean;
  price: PriceInfo;
}

/** A print as it appears in lists, search results and scan suggestions. */
export interface PrintSummary extends CardFacts {
  key: string;
  /** Languages in which this print exists. Exactly one when every language is a print of its own. */
  langs: string[];
  variants: VariantInfo[];
  /** Number of copies the signed-in user owns, over all variants and conditions. */
  owned: number;
}

export interface CardText {
  facts: { label: string; value: string }[];
  blocks: CardTextBlock[];
}

export interface CardTextBlock {
  kind: 'ability' | 'attack' | 'rule' | 'text' | 'flavor';
  title: string | null;
  /** Energy cost and the like, already readable. */
  cost: string | null;
  /** Damage and the like. */
  value: string | null;
  text: string | null;
}

/** What a marketplace says, dollars already converted to euros. */
export interface PublishedPrice {
  variantKey: string;
  source: 'cardmarket' | 'tcgplayer';
  trend: Cents | null;
  avg7: Cents | null;
  avg30: Cents | null;
  avg: Cents | null;
  low: Cents | null;
}

export interface PrintDetail extends PrintSummary {
  text: CardText | null;
  /** The same card in other languages and print runs: of every language the closest release first, then the second. */
  siblings: { key: string; lang: string; setName: string; number: string | null }[];
  /** All published figures, for people who want to check the value. */
  published: PublishedPrice[];
  links: { label: string; url: string }[];
}

/** One line of the collection: a print in one variant, language, condition and place. */
export interface CollectionRow extends CardFacts {
  id: number;
  printKey: string;
  variantKey: string;
  /** Label of the variant. */
  variant: string;
  finish: string | null;
  edition: string | null;
  condition: Condition;
  /** Grading company and grade, null for ungraded cards. */
  grader: string | null;
  grade: string | null;
  quantity: number;
  location: string | null;
  note: string | null;
  /** Paid for one piece. */
  paid: Cents | null;
  paidOn: Day | null;
  /** The owner's own valuation of one piece. */
  ownPrice: Cents | null;
  /** Market or own price of one piece, after the deduction for its condition if that is switched on. */
  price: PriceInfo;
  /** Change of the value of one piece. Null when there is no earlier value. */
  change7: Cents | null;
  change30: Cents | null;
  /** Id of the owner's photo for /api/photos/<photo>. */
  photo: string | null;
  addedAt: string;
  updatedAt: string;
}
