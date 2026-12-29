import type { CollectionRow } from '#shared/card.ts';
import { DEFAULT_COLUMNS } from '#shared/report/defaults.ts';
import { isNumeric, type ReportField } from '#shared/report/field.ts';
import { signsOf } from './marks.ts';
import { lineHeight, printWidth, STYLES } from './paper.ts';
import type { Style, Typesetter } from './typesetter.ts';

export interface Column {
  field: ReportField;
  /** Distance of the left edge from the margin. */
  x: number;
  width: number;
  /** Part of the width behind the amounts for signs such as S for an estimate. 0 when there are none. */
  signs: number;
}

export interface Plan {
  landscape: boolean;
  cell: Style;
  head: Style;
  columns: Column[];
  /** Chosen fields that find no room in the table. They go below each card as a text. */
  below: ReportField[];
}

/** How much room a column would like to have, in points. */
export interface Need {
  /** The longest word. With less, words have to be broken. */
  least: number;
  /** Every cell in a single line, in the order of the rows. */
  cells: readonly number[];
  /** Texts are the columns that take what is left over. */
  isText: boolean;
}

const GAP = 9;
/** Longer words, for example addresses in notes, may be broken. */
const LONG_WORD = 90;
/** When not even the longest words fit any more, the type may get smaller by this factor. */
const SMALLEST = 0.8;
/** Height of a landscape page compared to a portrait one, without margins and table head. */
const LANDSCAPE_HEIGHT = 0.65;

const sum = (numbers: readonly number[]): number => numbers.reduce((a, b) => a + b, 0);

/** Width at which the number of cells that fit into one line, minus the price of the width, is highest. */
const bestWidth = (least: number, ascending: readonly number[], price: number): number => {
  let best = least;
  let score = -Infinity;
  for (const [i, cell] of ascending.entries()) {
    const width = Math.max(least, cell);
    const own = i + 1 - price * width;
    if (own > score) [best, score] = [width, own];
  }
  return best;
};

/** Divides the room so that as few cells as possible need a second line. */
export const shareOut = (needs: readonly Need[], room: number): number[] => {
  const least = needs.map((need) => need.least);
  if (sum(least) >= room) return least.map((width) => (width * room) / sum(least));

  const ascending = needs.map(({ cells }) => cells.toSorted((a, b) => a - b));
  const widthsAt = (price: number) => ascending.map((cells, i) => bestWidth(least[i]!, cells, price));
  // The lowest price per point at which everything fits. Free of charge, no cell would wrap.
  let [low, high] = [0, 0];
  while (sum(widthsAt(high)) > room) high = high * 2 || 0.01;
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (sum(widthsAt(middle)) > room) low = middle;
    else high = middle;
  }
  const widths = widthsAt(high);

  // What is left goes to the columns that still wrap, then to all texts.
  const lacking = ascending.map((cells, i) => Math.max(0, (cells.at(-1) ?? 0) - widths[i]!));
  const left = room - sum(widths);
  if (sum(lacking) > left) return widths.map((width, i) => width + (left * lacking[i]!) / sum(lacking));
  const full = widths.map((width, i) => width + lacking[i]!);
  const takes = needs.some(({ isText }) => isText) ? needs.map(({ isText }) => isText) : needs.map(() => true);
  const more = (room - sum(full)) / sum(full.filter((_, i) => takes[i]));
  return full.map((width, i) => (takes[i] ? width * (1 + more) : width));
};

/** Estimated height of all rows. */
const heightOf = (needs: readonly Need[], widths: readonly number[]): number => {
  let lines = 0;
  for (let row = 0; row < needs[0]!.cells.length; row++)
    lines += Math.max(...needs.map(({ cells }, i) => Math.ceil(cells[row]! / widths[i]! - 0.001)), 1);
  return lines * lineHeight(STYLES.cell) + needs[0]!.cells.length * 5;
};

const needOf = (field: ReportField, rows: readonly CollectionRow[], type: Typesetter, signs: number): Need => {
  const { cell, head } = STYLES;
  const texts = rows.map((row) => field.show(row));
  const words = new Map(rows.map(({ lang }, i) => [texts[i]!, lang]));
  const longest = Math.max(0, ...[...words].map(([text, lang]) => type.longestWord(text, cell, lang)));
  return {
    least: Math.max(Math.min(longest, LONG_WORD), type.longestWord(field.label, head)) + signs,
    cells: rows.map(({ lang }, i) => type.width(texts[i]!, cell, lang) + signs),
    isText: !isNumeric(field),
  };
};

/** The fields that fit side by side on a landscape page. The usual columns of a printed report come first. */
const sideBySide = (fields: readonly ReportField[], needs: readonly Need[]): ReportField[] => {
  const isUsual = ({ id }: ReportField) => DEFAULT_COLUMNS.pdf.includes(id);
  let room = printWidth(true) + GAP;
  const fitting = fields
    .map((field, i) => ({ field, width: needs[i]!.least * SMALLEST + GAP }))
    .sort((a, b) => Number(isUsual(b.field)) - Number(isUsual(a.field)))
    .filter(({ width }) => {
      room -= width;
      return room >= 0;
    });
  return fields.filter((field) => fitting.some((entry) => entry.field === field));
};

/** Finds widths, orientation and type size for the chosen columns. */
export const planColumns = (chosen: readonly ReportField[], rows: readonly CollectionRow[], type: Typesetter): Plan => {
  // Signs belong to the price of one card. Without it they stand behind the value.
  const signed = chosen.find(({ id }) => id === 'price') ?? chosen.find(({ id }) => id === 'value');
  const signs = Math.max(0, ...rows.map(({ price }) => signsOf(price).length)) * STYLES.sign.size * 0.7;
  const all = chosen.map((field) => needOf(field, rows, type, field === signed ? signs : 0));
  const fields = sideBySide(chosen, all);
  const needs = all.filter((_, i) => fields.includes(chosen[i]!));
  const layout = (landscape: boolean) => {
    const room = printWidth(landscape) - GAP * (fields.length - 1);
    const scale = Math.max(SMALLEST, Math.min(1, room / sum(needs.map(({ least }) => least))));
    const widths = shareOut(needs, room / scale);
    return { landscape, scale, widths, pages: heightOf(needs, widths) / (landscape ? LANDSCAPE_HEIGHT : 1) };
  };
  const [upright, wide] = [layout(false), layout(true)];
  const { landscape, scale, widths } = upright.scale === 1 && upright.pages <= wide.pages ? upright : wide;

  let x = 0;
  const columns = fields.map((field, i): Column => {
    const column = { field, x, width: widths[i]! * scale, signs: field === signed ? signs * scale : 0 };
    x += column.width + GAP;
    return column;
  });
  const { cell, head } = STYLES;
  return {
    landscape,
    cell: { ...cell, size: cell.size * scale },
    head: { ...head, size: head.size * scale },
    columns,
    below: chosen.filter((field) => !fields.includes(field)),
  };
};
