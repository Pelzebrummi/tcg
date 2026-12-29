import type { AttrValue } from '#shared/game.ts';
import type { Cents } from '#shared/money.ts';
import { splitAdditions } from '../lib/names.ts';
import type { TcgProduct } from '../lib/tcgcsv.ts';

/** TCGplayer's codes. Higher ranks are rarer. */
export const RARITIES: Record<string, { name: string; rank: number }> = {
  C: { name: 'Common', rank: 1 },
  UC: { name: 'Uncommon', rank: 2 },
  R: { name: 'Rare', rank: 3 },
  E: { name: 'Epic', rank: 4 },
  S: { name: 'Secret', rank: 5 },
  NR: { name: 'Nova Rare', rank: 6 },
  IL: { name: 'Iconic Legend', rank: 7 },
  IO: { name: 'Iconic Other', rank: 7 },
  IS: { name: 'Iconic Secret', rank: 8 },
};

export interface CardName {
  name: string;
  /** Name and subtitle, empty for cards without a subtitle. */
  parts: string[];
  /** Additions that tell prints apart, such as "Brawl Champ". */
  stamps: string[];
}

/** Additions that only repeat the rarity or the number. */
const REPEATED = /^(epic|rare|secret|ilegend|io|isecret|[ab]|\d{3}[ab]?)$/i;

export const readName = (productName: string): CardName => {
  const { name, additions } = splitAdditions(productName);
  const split = name.indexOf(' - ');
  return {
    name,
    parts: split < 0 ? [] : [name.slice(0, split), name.slice(split + 3)],
    stamps: additions.filter((addition) => !REPEATED.test(addition)),
  };
};

/** "B011" becomes β011 as printed and 011 as part of the key, because the run is already in the set's key. */
export const readNumber = (number: string | undefined): { printed: string; card: string } | null => {
  const m = /^([βB]?)(\d{1,3})([a-z]?)$/i.exec(number?.trim() ?? '');
  if (!m) return null;
  const card = m[2]!.padStart(3, '0') + m[3]!.toLowerCase();
  return { printed: (m[1] ? 'β' : '') + card, card };
};

export const listOf = (text: string | undefined): string[] => [
  ...new Set(
    (text ?? '')
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean),
  ),
];

/** Printed cost. TCGplayer writes 0 for the dash on legends. */
export const costOf = ({ attributes }: TcgProduct): number | null => {
  const cost = digits(attributes.get('Cost'));
  return cost === 0 && attributes.get('CardType') === 'Legend' ? null : cost;
};

/** The number in "05", "6+", "+2" or "x2". */
export const digits = (text: string | undefined): number | null => {
  const found = /\d+/.exec(text ?? '')?.[0];
  return found === undefined ? null : Number(found);
};

/** Whether the card has the €$ sign and may be sold. */
export const sellable = ({ attributes }: TcgProduct): boolean | null =>
  attributes.has('Eddies') ? attributes.get('Eddies')!.toLowerCase() === 'true' : null;

/** Values for the facets in meta.ts. What the card does not have is left out. */
export const attributesOf = (product: TcgProduct): Record<string, AttrValue> => {
  const { attributes } = product;
  const tags = listOf(attributes.get('Tags'));
  const values = {
    color: attributes.get('Color') ?? null,
    cost: costOf(product),
    power: digits(attributes.get('Power')),
    ram: digits(attributes.get('RAM')),
    sell: sellable(product),
    tags: tags.length > 0 ? tags : null,
  };
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null)) as Record<string, AttrValue>;
};

/** Every print has one finish. Without a published price it follows from the rarity. */
export const finishOf = ({ attributes, finishes }: TcgProduct): { foil: boolean; sub: string; usd: Cents | null } => {
  const usual = ['C', 'UC'].includes(attributes.get('Rarity') ?? '') ? 'Normal' : 'Foil';
  const { sub, usd } = finishes.find((finish) => finish.sub === usual) ?? finishes[0] ?? { sub: usual, usd: null };
  return { foil: sub !== 'Normal', sub, usd };
};
