import type { CollectionRow } from '#shared/card.ts';
import { PRODUCT_NAMES } from '#shared/products.ts';
import { isList, type ReportField } from '#shared/report/field.ts';
import type { Group, ReportResult } from '#shared/report/run.ts';

/** Texts that Excel and Numbers take for something else: 016 becomes 16, 4/62 April 1962 and 9.5 the 9th of May. */
const isMisread = (text: string): boolean => {
  const parts = /^(\d{1,3})[./-](\d{1,3})$/.exec(text);
  if (parts) {
    const [first, second] = [Number(parts[1]), Number(parts[2])];
    const isDay = first <= 31 && second <= 12;
    const isMonth = first <= 12 && second <= 99;
    return isDay || isMonth;
  }
  return (
    /^(0\d+|\d{12,}|\d+e\d+|\d+[./-]\d+[./-]\d+)$/i.test(text) ||
    /^(jan|feb|mär|apr|mai|jun|jul|aug|sep|okt|nov|dez)\p{L}*\.? \d+$/iu.test(text)
  );
};

const textCell = (text: string): string => {
  let cell = text;
  // Would be calculated as a formula, and names and notes can come from anywhere.
  if (/^[=+\-@\t\r]/.test(text)) cell = `'${text}`;
  // Nobody sees a protected space, but with it the text stays a text.
  else if (isMisread(text)) cell = `${text}\u00a0`;
  return /[";\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
};

/** Numbers and days are written the way a German Excel reads them. */
const cellOf = (field: ReportField, row: CollectionRow): string =>
  isList(field) ? textCell(field.raw(row)) : field.raw(row);

interface Column {
  label: string;
  cell(row: CollectionRow): string;
}

/**
 * The chosen columns. As soon as there is a product, one behind the name says what each line is: a file is filtered
 * somewhere else, where nobody knows that from the name.
 */
const columnsOf = ({ rows, columns }: ReportResult): Column[] => {
  const chosen = columns.map((field): Column => ({ label: field.label, cell: (row) => cellOf(field, row) }));
  const ids = columns.map(({ id }) => id);
  if (ids.includes('product') || !rows.some(({ product }) => product)) return chosen;
  const kind: Column = { label: 'Art', cell: ({ product }) => (product ? PRODUCT_NAMES[product] : 'Karte') };
  return chosen.toSpliced(ids.indexOf('name') + 1, 0, kind);
};

/** Every card once in the order of the report, with the names of its groups on every level. */
const groupNames = ({ rows, groups, levels }: ReportResult): Map<CollectionRow, Set<string>[]> => {
  const names = new Map<CollectionRow, Set<string>[]>();
  const visit = (group: Group, depth: number) => {
    // The innermost groups come first, because they have the cards in their final order.
    for (const child of group.children) visit(child, depth + 1);
    for (const row of group.rows) {
      if (!names.has(row))
        names.set(
          row,
          Array.from(levels, () => new Set()),
        );
      names.get(row)![depth]!.add(group.label);
    }
  };
  for (const group of groups) visit(group, 0);
  return levels.length > 0 ? names : new Map(rows.map((row) => [row, []]));
};

/** A table for Excel, Numbers and the like: semicolons, decimal commas and a mark that it is UTF-8. */
export const writeCsv = (report: ReportResult): Buffer => {
  const { levels } = report;
  const columns = columnsOf(report);
  const head = [...levels.map(({ label }) => `Gruppe: ${label}`), ...columns.map(({ label }) => label)].map(textCell);
  const lines = [...groupNames(report)].map(([row, groups]) => [
    ...groups.map((names) => textCell([...names].join(', '))),
    ...columns.map(({ cell }) => cell(row)),
  ]);
  return Buffer.from(`\ufeff${[head, ...lines].map((cells) => `${cells.join(';')}\r\n`).join('')}`);
};
