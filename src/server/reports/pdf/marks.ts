import type { PriceInfo } from '#shared/card.ts';

export interface Mark {
  /** Printed behind the amount. */
  sign: string;
  name: string;
  text: string;
  applies(price: PriceInfo): boolean;
}

/** What a reader has to know about single prices. */
export const MARKS: readonly Mark[] = [
  {
    sign: 'E',
    name: 'Eigener Preis',
    text: 'Er wurde von Hand eingetragen und hat Vorrang vor dem Marktwert.',
    applies: ({ origin }) => origin === 'own',
  },
  {
    sign: 'S',
    name: 'Schätzung',
    text: 'Für diese Sprache gibt es keinen Preis. Der Wert stammt von derselben Karte auf Japanisch oder Englisch.',
    applies: ({ flags }) => flags.includes('estimate'),
  },
  {
    sign: 'D',
    name: 'Dollarpreis',
    text: 'Er stammt von TCGplayer und ist mit dem Kurs der Europäischen Zentralbank in Euro umgerechnet.',
    applies: ({ origin }) => origin === 'tcgplayer',
  },
  {
    sign: 'A',
    name: 'Älterer Preis',
    text: 'Zurzeit gibt es keinen aktuellen Preis. Das ist der letzte bekannte.',
    applies: ({ flags }) => flags.includes('old'),
  },
  {
    sign: 'P',
    name: 'Preissprung',
    text: 'Der neue Preis weicht extrem ab. Bis er sich bestätigt, gilt der alte.',
    applies: ({ flags }) => flags.includes('held'),
  },
];

/** Signs behind an amount, for example "SA". */
export const signsOf = (price: PriceInfo): string =>
  price.value === null
    ? ''
    : MARKS.filter((mark) => mark.applies(price))
        .map(({ sign }) => sign)
        .join('');
