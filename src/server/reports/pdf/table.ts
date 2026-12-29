import type { CollectionRow } from '#shared/card.ts';
import { isNumeric, type Totals } from '#shared/report/field.ts';
import type { Column, Plan } from './columns.ts';
import { signsOf } from './marks.ts';
import { ascent, COLORS, lineHeight, type Paper, STYLES } from './paper.ts';
import type { Style } from './typesetter.ts';

const PAD = 2.4;
/** A row with more lines than this may go on on the next page, for example one with a long note. */
const KEPT = 8;

interface PreparedRow {
  /** With less room than this, the row belongs on the next page. */
  needed: number;
  write(): void;
}

export interface Table {
  writeHead(): void;
  prepare(row: CollectionRow): PreparedRow;
  /** The label may run on over everything before the first sum. */
  writeTotals(totals: Totals, label: string): void;
}

/** The table of the cards in the widths of the plan. */
export const createTable = (paper: Paper, { columns, below, cell, head }: Plan): Table => {
  const { type, left, right } = paper;
  const line = lineHeight(cell);
  const amount: Style = { ...cell, face: 'label', size: cell.size * 1.08 };
  const missing: Style = { ...cell, color: COLORS.faint };
  const detail: Style = { ...cell, color: COLORS.soft };

  const writeCell = (column: Column, text: string, y: number, style: Style, lang: string | null = null) => {
    const { x, width, signs, field } = column;
    const start = field.align === 'end' ? x + width - signs - type.width(text, style, lang) : x;
    type.write(text, left + start, y, style, lang);
  };

  const labels = columns.map(({ field, width, signs }) => type.wrap(field.label, head, width - signs));
  const labelLines = Math.max(...labels.map((lines) => lines.length));

  return {
    writeHead: () => {
      for (const [i, lines] of labels.entries())
        for (const [at, text] of lines.entries()) {
          // Short labels stand directly above the line.
          const y = paper.y + ascent(head) + (labelLines - lines.length + at) * lineHeight(head);
          writeCell(columns[i]!, text, y, head);
        }
      paper.y += labelLines * lineHeight(head) + 2;
      paper.line(paper.y, COLORS.edge, 0.8);
    },

    prepare: (row) => {
      const { lang } = row;
      const cells = columns.map(({ field, width, signs }) => type.wrap(field.show(row), cell, width - signs, lang));
      const height = Math.max(...cells.map((lines) => lines.length));
      const details = below.filter((field) => field.raw(row)).map((field) => `${field.label}:\u00a0${field.show(row)}`);
      const detailLines = details.length > 0 ? type.wrap(details.join('; '), detail, right - left, lang) : [];
      const lines = height + detailLines.length;

      const writeLine = (at: number, y: number) => {
        if (at >= height) {
          type.write(detailLines[at - height]!, left, y, detail, lang);
          return;
        }
        for (const [i, column] of columns.entries()) {
          const { field } = column;
          const text = cells[i]![at];
          if (text) writeCell(column, text, y, !isNumeric(field) ? cell : field.raw(row) ? amount : missing, lang);
          if (at === 0 && column.signs > 0)
            type.write(signsOf(row.price), left + column.x + column.width - column.signs + 1.2, y - 2, STYLES.sign);
        }
      };

      return {
        needed: Math.min(lines, KEPT) * line + 2 * PAD,
        write: () => {
          for (let from = 0; from < lines; ) {
            if (from > 0) paper.turn();
            const count = Math.max(1, Math.min(lines - from, Math.floor((paper.room() - 2 * PAD) / line)));
            const y = paper.y + PAD + ascent(cell);
            for (let i = 0; i < count; i++) writeLine(from + i, y + i * line);
            paper.y += count * line + 2 * PAD;
            from += count;
          }
          paper.line(paper.y, COLORS.ruling, 0.5);
        },
      };
    },

    writeTotals: (totals, label) => {
      const summed = columns.flatMap((column) => {
        const { field } = column;
        if (!isNumeric(field) || !field.total) return [];
        const value = field.total(totals);
        return [{ column, text: value === null ? '–' : field.format(value) }];
      });
      if (summed.length === 0) return;
      const start = columns.find(({ field }) => !isNumeric(field))?.x ?? null;
      const end = summed.find(({ column }) => column.x > (start ?? 0))?.column.x ?? right - left;
      const lines = start === null ? [] : type.wrap(label, amount, end - start - 6);
      const height = Math.max(1, lines.length) * line;
      paper.reserve(height + 3 * PAD);
      paper.line(paper.y, COLORS.ink, 0.8);
      const y = paper.y + 1.5 * PAD + ascent(cell);
      for (const [i, text] of lines.entries()) type.write(text, left + start!, y + i * line, amount);
      for (const { column, text } of summed) writeCell(column, text, y, amount);
      paper.y += height + 3 * PAD;
    },
  };
};
