import type { FieldId } from '#shared/report/config.ts';
import { isNumeric, type NumberField, type ReportField } from '#shared/report/field.ts';
import type { Column } from './DataTable.tsx';

type Width = Column<never>['width'];

/** For letters of 15 pixels. Together the usual columns of the desktop then fit into a window of 1366 pixels. */
const WIDTHS: Partial<Record<FieldId, Width>> = {
  name: [164, 3],
  set: [100, 2],
  number: [86, 0.4],
  lang: [58, 0.2],
  condition: [86, 0.6],
  artist: [110, 1],
  note: [160, 2],
  quantity: [70, 0.2],
  gain: [98, 0.4],
  change7: [98, 0.4],
  change30: [98, 0.4],
};
const FIGURES = { money: [84, 0.4], number: [74, 0.4] } as const;

/** An iPad has larger letters, and so has a browser that enlarges nothing but text. */
const enlarged = (width: number): number =>
  Math.ceil((width * Number.parseFloat(getComputedStyle(document.documentElement).fontSize)) / 15);

/** Room for the usual values of a field, for the longest word of its head, and for a content of known width. */
export const widthOf = (field: ReportField, content = 0): Width => {
  const [least, share] =
    WIDTHS[field.id] ?? (isNumeric(field) ? FIGURES[field.kind] : field.kind === 'day' ? [92, 0.4] : [84, 1]);
  const word = Math.max(...field.label.split(' ').map(({ length }) => length)) * 5.4;
  return [enlarged(Math.max(least, Math.max(word, content) + 14)), share];
};

const CHANGES: ReadonlySet<FieldId> = new Set(['gain', 'change7', 'change30']);
/** Gains and losses. They get a sign, an arrow and a colour. */
export const isChange = (field: ReportField): boolean => CHANGES.has(field.id);

/** Room for all of these figures. Texts may be cut, but half an amount would be a wrong one. */
export const widthOfFigures = (field: NumberField, values: readonly (number | null)[]): Width => {
  const known = values.filter((value) => value !== null);
  const longest = [Math.max(0, ...known), Math.min(0, ...known)].map((value) => field.format(value).length);
  return widthOf(field, Math.max(...longest) * 7.2 + (isChange(field) ? 17 : 0));
};
