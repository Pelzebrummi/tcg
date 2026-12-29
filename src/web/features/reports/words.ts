export const count = new Intl.NumberFormat('de-DE');
const percent = [0, 1].map(
  (digits) => new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: digits }),
);

/** 1 becomes "1 Karte", 1234 "1.234 Karten". */
export const pieces = (number: number): string => `${count.format(number)} ${number === 1 ? 'Karte' : 'Karten'}`;

/** 0.264 becomes "26 %", 0.034 "3,4 %". A part so small that it would round to nothing is still there. */
export const formatShare = (share: number): string =>
  share > 0 && share < 0.0005 ? 'unter 0,1\u00a0%' : percent[share < 0.0995 ? 1 : 0]!.format(share);
