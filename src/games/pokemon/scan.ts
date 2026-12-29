import { shortNumber } from '#shared/text.ts';
import type { ScanConfig } from '../types.ts';

/** Letters that text recognition confuses with digits. */
const LOOKALIKES: Record<string, string> = {
  O: '0',
  o: '0',
  D: '0',
  Q: '0',
  I: '1',
  l: '1',
  i: '1',
  L: '1',
  Z: '2',
  z: '2',
  S: '5',
  s: '5',
  B: '8',
};

const plain = (text: string): string =>
  text
    .replace(/[^0-9A-Za-z/]/g, '')
    .replace(/[OoDQIliLZzSsB]/g, (letter) => LOOKALIKES[letter]!)
    .toUpperCase();

/** Whether two texts differ by at most one inserted, missing or wrong character. */
const nearlyEqual = (a: string, b: string): boolean => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return Math.max(a.length, b.length) - start - end <= 1;
};

const isDigit = (c: string | undefined): boolean => c !== undefined && /\d/.test(c);

/** 039/128 is also read as 39/128 and 39/128 as 039/128. A V-UNION consists of four cards with a number each. */
const spellings = (number: string): string[] => {
  const all = (number.match(/\S+\/\S+/g) ?? [number]).flatMap((one) => {
    const slash = one.indexOf('/');
    if (slash < 0) return [plain(one)];
    const short = shortNumber(one);
    const total = one.slice(slash + 1);
    return [plain(one), plain(`${short}/${shortNumber(total)}`), plain(`${short.padStart(3, '0')}/${total}`)];
  });
  return [...new Set(all)].filter(Boolean);
};

/** How well one spelling fits one line that was read. */
const fitLine = (wanted: string, line: string): number => {
  // Short numbers without a total are everywhere by chance, so they count half and only as a whole number.
  if (wanted.length < 4) return new RegExp(`(?<!\\d)${wanted}(?!\\d)`).test(line) ? 0.5 : 0;
  let best = 0;
  // A window may end one character early, so that a missing last character still counts as one mistake.
  for (let i = 0; i < Math.max(1, line.length - wanted.length + 2); i++) {
    const read = line.slice(i, i + wanted.length);
    // A digit directly before the match makes it more likely the end of another number.
    if (read === wanted) best = Math.max(best, i > 0 && isDigit(wanted[0]) && isDigit(line[i - 1]) ? 0.7 : 1);
    else if (nearlyEqual(read, wanted)) best = Math.max(best, 0.6);
  }
  return best;
};

/** How well the number of a print fits the recognised lines. The factors were tuned on photographed cards. */
export const fitNumber: ScanConfig['fitNumber'] = (number, lines) => {
  const read = lines.map(plain);
  let best = 0;
  for (const wanted of spellings(number)) for (const line of read) best = Math.max(best, fitLine(wanted, line));
  return best;
};

export const scan: ScanConfig = {
  // The lower half with a margin: number and language are printed at the bottom, on old Japanese cards to the right.
  region: { x0: -0.12, x1: 1.12, y0: 0.45, y1: 1.12, width: 960, turn: 0 },
  fitNumber,
  readsLanguage: true,
};
