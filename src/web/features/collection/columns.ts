import type { CollectionRow } from '#shared/card.ts';
import type { FieldId } from '#shared/report/config.ts';
import { isNumeric, type NumberField, type ReportField } from '#shared/report/field.ts';
import { widthOf } from './letters.ts';
import { doubtOf } from './Worth.tsx';

/** Names for the heads of columns whose entries are much shorter than the name of the field. */
const SHORT: Partial<Record<FieldId, string>> = {
  quantity: 'Stück',
  paidTotal: 'Bezahlt',
  change7: '7 Tage',
  change30: '30 Tage',
};
export const headOf = ({ id, label }: ReportField): string => SHORT[id] ?? label;

/** What rows and pictures show of every card. */
const ALWAYS: ReadonlySet<FieldId> = new Set(['value', 'price', 'quantity']);
/** The figure the cards are sorted by, when nobody would see it outside of the table. */
export const hiddenFigure = (field: ReportField | undefined): ReportField | null =>
  field && ['number', 'money', 'day'].includes(field.kind) && !ALWAYS.has(field.id) ? field : null;

/** Short entries say nothing any more when a part of them is missing. */
const WHOLE: ReadonlySet<FieldId> = new Set(['lang', 'number', 'condition']);
/** Whether a column may cut its texts off. */
export const canGiveWay = ({ id, kind }: ReportField): boolean =>
  (kind === 'text' || kind === 'option' || kind === 'options') && !WHOLE.has(id);

/** Share of the texts that may be longer than their column. A few very long ones must not make it wide. */
const TOO_LONG = 0.1;

/** A card with a text as long as the column has to be. */
const longest = (rows: readonly CollectionRow[], field: ReportField): CollectionRow[] => {
  const known = rows.filter((row) => field.raw(row));
  let spare = canGiveWay(field) ? known.length * TOO_LONG : 0;
  const found = [...Map.groupBy(known, (row) => field.show(row))]
    .map(([text, same]) => ({ row: same[0]!, count: same.length, width: widthOf(text) }))
    .sort((a, b) => b.width - a.width)
    .find(({ count }) => {
      spare -= count;
      return spare < 0;
    });
  return found ? [found.row] : [];
};

/** The widest figure of every kind: with a plus, a minus or a mark, and what stands in place of 0 or of none. */
const widest = (rows: readonly CollectionRow[], field: NumberField): CollectionRow[] => {
  const found = new Map<string, { row: CollectionRow; size: number }>();
  for (const row of rows) {
    const value = field.read(row);
    const kind = value === null ? '' : `${Math.sign(value)} ${doubtOf(row)}`;
    // All amounts have two decimal places, so the highest is the widest. Otherwise 24,4 is wider than 100.
    const size = field.kind === 'money' ? Math.abs(value ?? 0) : widthOf(field.show(row));
    if (size >= (found.get(kind)?.size ?? 0)) found.set(kind, { row, size });
  }
  return [...new Set([...found.values()].map(({ row }) => row))];
};

/** A column of the table and what decides how wide it is. */
export interface TableColumn {
  field: ReportField;
  /** Cards with the widest entries. */
  widest: readonly CollectionRow[];
  /** Exceeds every total in the column. Null where nothing is added up. */
  sum: number | null;
}

export const columnOf = (field: ReportField, rows: readonly CollectionRow[]): TableColumn => {
  if (!isNumeric(field)) return { field, widest: longest(rows, field), sum: null };
  // The total of a percentage lies between its entries.
  const isSum = field.total !== null && field.id !== 'gainPercent';
  const sum = isSum ? rows.reduce((all, row) => all + Math.abs(field.read(row) ?? 0), 0) : null;
  return { field, widest: widest(rows, field), sum };
};
