import type { ScanConfig } from '../types.ts';

/** The number as read from one line of text, or null when the line is something else. */
const readLine = (line: string): string | null => {
  const text = line
    .replace(/[\s.,:;'"\-_/\\|()[\]]/g, '')
    .toLowerCase()
    .replaceAll('o', '0');
  const m = /^(.?)(\d{3})([ab]?)$/.exec(text);
  return m && (m[1] ? 'β' : '') + m[2]! + m[3]!;
};

/**
 * Every printed number has three digits, so whatever single character stands in front of them is the beta sign. Text
 * recognition returned it as 0, B, 8 or 6 on 180 real photos.
 *
 * Only whole lines count. The number stands alone on its stripe: it was a line of its own on all 174 photos on which
 * it was read at all, while longer lines with three digits in a row were misread text.
 */
export const fitNumber = (number: string, lines: readonly string[]): number =>
  lines.some((line) => readLine(line) === number.toLowerCase()) ? 1 : 0;

export const scan: ScanConfig = {
  // The yellow stripe at the lower left, printed at an angle of 45 degrees.
  region: { x0: -0.15, x1: 0.45, y0: 0.7, y1: 1.15, width: 1100, turn: -45 },
  fitNumber,
  // English and French cards have the same number and set code.
  readsLanguage: false,
};
