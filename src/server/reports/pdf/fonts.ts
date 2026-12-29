import { readFileSync } from 'node:fs';
import path from 'node:path';
import { create, type Font } from 'fontkit';

const FILES = {
  label: 'sofia-sans-condensed.woff',
  text: 'noto-sans.woff',
  th: 'noto-sans-thai.woff',
  ja: 'noto-sans-jp.woff',
  ko: 'noto-sans-kr.woff',
  'zh-Hant': 'noto-sans-tc.woff',
  'zh-Hans': 'noto-sans-sc.woff',
};
export type FontId = keyof typeof FILES;
/** label for titles and amounts, text for everything else. Both borrow what they lack from the other fonts. */
export type Face = 'label' | 'text';

/** Printed for characters that no font has, so that nobody overlooks a missing letter. */
export const UNKNOWN = '\ufffd';

const opened = new Map<FontId, Font>();

/** Opened on first use: together they have 60,000 characters, and most reports need only the Latin ones. */
export const fontOf = (id: FontId): Font => {
  let font = opened.get(id);
  if (!font) {
    font = create(readFileSync(path.join(import.meta.dirname, '../fonts', FILES[id]))) as Font;
    opened.set(id, font);
  }
  return font;
};

const EASTERN: readonly FontId[] = ['ja', 'ko', 'zh-Hant', 'zh-Hans'];

/** The same Chinese character looks different in each country, so the font of the card's language comes first. */
const fontsFor = (face: Face, lang: string | null): FontId[] => {
  const own = EASTERN.filter((id) => id === lang);
  return [...new Set<FontId>([face, 'text', 'th', ...own, ...EASTERN])];
};

export interface Run {
  font: FontId;
  text: string;
}

const clusters = new Intl.Segmenter('de', { granularity: 'grapheme' });
/** Controls, joiners and variation selectors have no picture of their own. */
const INVISIBLE = /[\p{Cc}\p{Cf}]|\p{Variation_Selector}/gu;

/** Splits a line into parts that one font can draw. */
export const runsOf = (line: string, face: Face, lang: string | null): Run[] => {
  const fonts = fontsFor(face, lang);
  const runs: Run[] = [];
  const add = (font: FontId, text: string) => {
    const last = runs.at(-1);
    if (last?.font === font) last.text += text;
    else runs.push({ font, text });
  };
  const fontWith = (text: string) =>
    fonts.find((id) => [...text].every((char) => fontOf(id).hasGlyphForCodePoint(char.codePointAt(0)!)));

  // Accents that were typed as a character of their own become one with their letter, which every font can draw.
  for (const { segment } of clusters.segment(line.normalize().replace(/[\t-\r]+/g, ' '))) {
    const text = segment.replace(INVISIBLE, '');
    if (!text) continue;
    const font = fontWith(text);
    const [first, ...marks] = text;
    if (font) add(font, text);
    else if (!fontWith(first!)) add('text', UNKNOWN);
    else for (const char of [first!, ...marks]) add(fontWith(char) ?? 'text', fontWith(char) ? char : UNKNOWN);
  }
  return runs;
};
