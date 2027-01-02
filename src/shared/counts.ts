const whole = new Intl.NumberFormat('de-DE');

/** 1234 becomes "1.234". */
export const formatCount = (count: number): string => whole.format(count);

/** "1 Karte" or "1.234 Karten". */
export const cardsText = (count: number): string => `${whole.format(count)} ${count === 1 ? 'Karte' : 'Karten'}`;

/** "1 Produkt" or "1.234 Produkte". */
export const productsText = (count: number): string => `${whole.format(count)} ${count === 1 ? 'Produkt' : 'Produkte'}`;

/** "12 Karten und 3 Produkte". What there is none of stays out. */
export const piecesText = ({ cards, products }: { cards: number; products: number }): string =>
  products === 0
    ? cardsText(cards)
    : cards === 0
      ? productsText(products)
      : `${cardsText(cards)} und ${productsText(products)}`;
