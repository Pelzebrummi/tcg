import type { Style, Typesetter } from './typesetter.ts';

/** The light colours of the app, see src/web/ui/tokens.css. */
export const COLORS = {
  ink: '#17201e',
  soft: '#4c5a55',
  faint: '#6c7974',
  ruling: '#cfdceb',
  edge: '#b3bbb6',
  rule: '#d0353f',
  pen: '#2c3fc0',
};

const label = (size: number, color = COLORS.ink): Style => ({ face: 'label', size, color });
const text = (size: number, color = COLORS.ink): Style => ({ face: 'text', size, color });

export const STYLES = {
  title: { ...label(26), looseDigits: true },
  hero: { ...label(30), looseDigits: true },
  heading: { ...label(15), looseDigits: true },
  figure: label(10.5),
  text: text(8.5),
  soft: text(8.5, COLORS.soft),
  small: text(7, COLORS.soft),
  /** Table of the cards. The plan makes these smaller when there are many columns. */
  cell: text(7.5),
  head: text(7, COLORS.soft),
  sign: label(6, COLORS.soft),
};

/** Distance of the baselines in units of the font size. Han and Thai characters need this much. */
const LEADING = 1.38;
export const lineHeight = ({ size }: Style): number => size * LEADING;
/** From the top of a line to its baseline. */
export const ascent = ({ size }: Style): number => size * 1.05;

/** A4 in points. */
const SHORT = 595.28;
const LONG = 841.89;
const SIDE = 45;
const TOP = 44;
const BOTTOM = 50;

export const printWidth = (landscape: boolean): number => (landscape ? LONG : SHORT) - 2 * SIDE;

/** Left and right end of something on a page. */
export interface Span {
  left: number;
  right: number;
}

/** The pages of a document and the place where the next thing goes. */
export interface Paper extends Span {
  readonly doc: PDFKit.PDFDocument;
  readonly type: Typesetter;
  /** Height of a page. */
  readonly height: number;
  /** Number of the current page. */
  page: number;
  y: number;
  /** Where the content of the current page begins, below what is repeated. */
  start: number;
  /** Repeated at the top of every new page, for example the head of a table. */
  repeat: (() => void) | null;
  /** Height that is still free on this page. */
  room(): number;
  turn(): void;
  /** Starts a new page unless there is this much room or the page is still empty. */
  reserve(height: number): void;
  line(y: number, color: string, width: number, span?: Span): void;
  /** Writes text that ends at x. */
  writeLeftOf(text: string, x: number, y: number, style: Style): void;
  /** Wrapped text. Continues on the next page if it has to. */
  flow(text: string, style: Style, span?: Span): void;
}

/** pdfkit keeps every drawing command as an array of its own. For a few hundred pages that takes 100 MB and more. */
const pack = (page: PDFKit.PDFPage): void => {
  const content = page.content as unknown as { buffer: Uint8Array[] };
  content.buffer = [Buffer.concat(content.buffer)];
};

export const openPaper = (doc: PDFKit.PDFDocument, type: Typesetter, landscape: boolean): Paper => {
  const [width, height] = landscape ? [LONG, SHORT] : [SHORT, LONG];
  const paper: Paper = {
    doc,
    type,
    left: SIDE,
    right: width - SIDE,
    height,
    page: 0,
    y: TOP,
    start: TOP,
    repeat: null,
    room: () => height - BOTTOM - paper.y,
    turn: () => {
      if (paper.page > 0) pack(doc.page);
      doc.addPage({ size: 'A4', layout: landscape ? 'landscape' : 'portrait', margin: 0 });
      paper.page++;
      paper.y = TOP;
      paper.repeat?.();
      paper.start = paper.y;
    },
    reserve: (needed) => {
      if (paper.room() < needed && paper.y > paper.start) paper.turn();
    },
    line: (y, color, thickness, { left, right } = paper) => {
      doc.moveTo(left, y).lineTo(right, y).lineWidth(thickness).stroke(color);
    },
    writeLeftOf: (content, x, y, style) => type.write(content, x - type.width(content, style), y, style),
    flow: (content, style, { left, right } = paper) => {
      for (const line of type.wrap(content, style, right - left)) {
        paper.reserve(lineHeight(style));
        type.write(line, left, paper.y + ascent(style), style);
        paper.y += lineHeight(style);
      }
    },
  };
  return paper;
};

/** Title of a section with the red line of an index card. `below` is the height that must fit under it. */
export const writeHeading = (paper: Paper, content: string, below: number): void => {
  const { heading } = STYLES;
  paper.reserve(18 + lineHeight(heading) + 7 + below);
  if (paper.y > TOP) paper.y += 18;
  paper.flow(content, heading);
  paper.line(paper.y + 2, COLORS.rule, 0.9);
  paper.y += 7;
};
