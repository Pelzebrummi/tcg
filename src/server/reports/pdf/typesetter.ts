import { type Face, type FontId, fontOf, runsOf } from './fonts.ts';

export interface Style {
  face: Face;
  size: number;
  color: string;
  /** For large amounts that stand alone. Otherwise all digits are equally wide, so that columns line up. */
  looseDigits?: boolean;
}

type Lang = string | null;

export interface Typesetter {
  width(text: string, style: Style, lang?: Lang): number;
  /** Width of the longest part that should not be broken. */
  longestWord(text: string, style: Style, lang?: Lang): number;
  /** Breaks a text into lines that fit. Nothing gets lost, words that are too long are broken anywhere. */
  wrap(text: string, style: Style, width: number, lang?: Lang): string[];
  /** Writes one line. y is the baseline. */
  write(text: string, x: number, y: number, style: Style, lang?: Lang): void;
}

const words = new Intl.Segmenter('de', { granularity: 'word' });
const clusters = new Intl.Segmenter('de', { granularity: 'grapheme' });

/** Scripts without spaces between words. Intl knows their words, so a line can end after any of them. */
const UNSPACED = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}ー';
const UNSPACED_END = new RegExp(`[${UNSPACED}・、。」』】]$`, 'u');
const UNSPACED_START = new RegExp(`^[${UNSPACED}「『【]`, 'u');

const mayBreak = (before: string, after: string): boolean => {
  if (/^[\s\p{Pe}\p{Pf}\p{Po}ー]/u.test(after) || /[\p{Ps}\p{Pi}]$/u.test(before)) return false;
  // A protected space keeps an amount and its unit together.
  if (/[^\S\u00a0]$/.test(before) || /\p{L}[-‐–/]$/u.test(before)) return true;
  return UNSPACED_END.test(before) && UNSPACED_START.test(after);
};

/** Parts of a text between which a line may end. */
const partsOf = (text: string): string[] => {
  const parts: string[] = [];
  for (const { segment } of words.segment(text)) {
    const last = parts.at(-1);
    if (last === undefined || mayBreak(last, segment)) parts.push(segment);
    else parts[parts.length - 1] = last + segment;
  }
  return parts;
};

interface MeasuredRun {
  font: FontId;
  text: string;
  /** In units of the font size. */
  width: number;
}

export const createTypesetter = (doc: PDFKit.PDFDocument): Typesetter => {
  /** pdfkit takes opened fonts, only its types do not know that. */
  const use = (id: FontId, size: number) => doc.font(fontOf(id) as unknown as Buffer, size);

  const featuresOf = ({ looseDigits }: Style): PDFKit.Mixins.OpenTypeFeatures[] | undefined =>
    looseDigits ? ['pnum'] : undefined;

  const known = new Map<string, MeasuredRun[]>();
  const measured = (text: string, style: Style, lang: Lang): MeasuredRun[] => {
    const { face, looseDigits } = style;
    const key = `${face} ${looseDigits} ${lang} ${text}`;
    let runs = known.get(key);
    if (!runs) {
      const features = featuresOf(style);
      runs = runsOf(text, face, lang).map((run) => ({
        ...run,
        width: use(run.font, 1).widthOfString(run.text, { features }),
      }));
      known.set(key, runs);
    }
    return runs;
  };

  const width: Typesetter['width'] = (text, style, lang = null) =>
    measured(text, style, lang).reduce((sum, run) => sum + run.width, 0) * style.size;

  /** Widths from the plan were multiplied and divided, so they can be off by a hair. */
  const fits = (needed: number, room: number) => needed <= room + 0.01;

  /** Number of characters of a word that fit into a line, at least one. */
  const fitting = (word: string, style: Style, room: number, lang: Lang): number => {
    let end = 0;
    for (const { segment, index } of clusters.segment(word)) {
      const next = index + segment.length;
      if (end > 0 && !fits(width(word.slice(0, next), style, lang), room)) break;
      end = next;
    }
    return end;
  };

  return {
    width,

    longestWord: (text, style, lang = null) =>
      Math.max(0, ...partsOf(text).map((part) => width(part.trimEnd(), style, lang))),

    wrap: (text, style, room, lang = null) => {
      const isShort = (part: string, before = 0) => fits(before + width(part.trimEnd(), style, lang), room);
      const lines: string[] = [];
      for (const paragraph of text.split(/\r?\n/)) {
        let line = '';
        let used = 0;
        for (const part of isShort(paragraph) ? [paragraph] : partsOf(paragraph)) {
          let rest = part;
          if (!isShort(rest, used)) {
            if (line) lines.push(line.trimEnd());
            [line, used] = ['', 0];
            while (!isShort(rest)) {
              const end = fitting(rest, style, room, lang);
              if (end === rest.length) break;
              lines.push(rest.slice(0, end));
              rest = rest.slice(end);
            }
          }
          line += rest;
          used += width(rest, style, lang);
        }
        lines.push(line.trimEnd());
      }
      return lines;
    },

    write: (text, x, y, style, lang = null) => {
      const options = { lineBreak: false, baseline: 'alphabetic', features: featuresOf(style) } as const;
      let at = x;
      for (const run of measured(text, style, lang)) {
        use(run.font, style.size).fillColor(style.color).text(run.text, at, y, options);
        at += run.width * style.size;
      }
    },
  };
};
