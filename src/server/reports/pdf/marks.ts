import type { PriceInfo } from '#shared/card.ts';
import { PRICE_FLAGS, type PriceFlag } from '#shared/valuation.ts';

export interface Mark {
  /** Printed behind the amount. */
  sign: string;
  name: string;
  text: string;
  applies(price: PriceInfo): boolean;
}

/** In the words of the app. */
const flagged = (sign: string, flag: PriceFlag): Mark => {
  const { label: name, text } = PRICE_FLAGS[flag];
  return { sign, name, text, applies: ({ flags }) => flags.includes(flag) };
};

/** What a reader has to know about single prices. */
export const MARKS: readonly Mark[] = [
  {
    sign: 'E',
    name: 'Eigener Preis',
    text: 'Er wurde von Hand eingetragen und hat Vorrang vor dem Marktwert.',
    applies: ({ origin }) => origin === 'own',
  },
  flagged('S', 'estimate'),
  {
    sign: 'D',
    name: 'Dollarpreis',
    text: 'Er stammt von TCGplayer und ist mit dem Kurs der Europäischen Zentralbank in Euro umgerechnet.',
    applies: ({ origin }) => origin === 'tcgplayer',
  },
  flagged('A', 'old'),
  flagged('P', 'held'),
  flagged('H', 'high'),
  flagged('G', 'shared'),
];

/** Signs behind an amount, for example "SA". */
export const signsOf = (price: PriceInfo): string =>
  price.value === null
    ? ''
    : MARKS.filter((mark) => mark.applies(price))
        .map(({ sign }) => sign)
        .join('');
