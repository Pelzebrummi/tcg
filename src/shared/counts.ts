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

/** What is counted: cards, or pieces as soon as a product can be among them. */
export const unitWord = ({ products }: { products: number }): string => (products === 0 ? 'Karten' : 'Stück');

/** Counts a part of `all`: "12 Karten", or "15 Stück" as soon as a product can be among them. */
export const unitsText = (count: number, all: { products: number }): string =>
  all.products === 0 ? cardsText(count) : `${whole.format(count)} Stück`;

/** What to call a list: "Karten", "Produkte" or "Karten und Produkte". */
export const kindsText = ({ cards, products }: { cards: number; products: number }): string =>
  products === 0 ? 'Karten' : cards === 0 ? 'Produkte' : 'Karten und Produkte';
