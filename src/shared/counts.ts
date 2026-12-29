const whole = new Intl.NumberFormat('de-DE');

/** 1234 becomes "1.234". */
export const formatCount = (count: number): string => whole.format(count);

/** "1 Karte" or "1.234 Karten". */
export const cardsText = (count: number): string => `${whole.format(count)} ${count === 1 ? 'Karte' : 'Karten'}`;
