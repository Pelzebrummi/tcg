import type { CollectionRow } from '../card.ts';
import type { Day } from '../days.ts';
import type { FieldId, Filter } from './config.ts';

/** Filter value and group key of rows that have no value in a field, for example cards without a storage place. */
export const NONE = '';

/** Figures of a set of rows. An amount is null when there are pieces, but none of them has the figure. */
export interface Totals {
  pieces: number;
  /** The pieces that are cards, and those that are sealed products. */
  cards: number;
  products: number;
  /** Different ones: the same print in two variants or conditions counts once, in two languages twice. */
  distinct: number;
  /** Covers all pieces except `withoutPrice`. */
  value: number | null;
  /** Pieces without a price. Never part of `value`, so always show them next to it. */
  withoutPrice: number;
  /** Part of `value` that rests on estimated prices. */
  estimated: number;
  paid: number | null;
  /** Pieces with a known purchase price. */
  paidPieces: number;
  /** Value minus purchase price of the `gainPieces`, the pieces for which both are known. */
  gain: number | null;
  gainPieces: number;
  /** `gain` in percent of what was paid for the same pieces. */
  gainPercent: number | null;
  change7: number | null;
  change30: number | null;
}

/** A group of neighbouring numbers or days. */
export interface Bucket {
  key: string;
  label: string;
  order: number;
  /** Matches exactly the values in the bucket. */
  filter: Filter;
}

interface FieldBase {
  id: FieldId;
  label: string;
  /** Set for the facets of one game, null for fields every card has. */
  game: string | null;
  can: { filter: boolean; sort: boolean; group: boolean; column: boolean };
  align: 'start' | 'end';
  /** Phrases for rows without and with a value, for example "Ohne Lagerort" and "Mit Lagerort". */
  missing: string;
  present: string;
  /** Cell text on screen and in the PDF. */
  show(row: CollectionRow): string;
  /** Cell text in the CSV: German decimal comma, no unit, empty when there is no value. */
  raw(row: CollectionRow): string;
}

/** Fields whose values are picked from a list. */
interface ListField extends FieldBase {
  /** German label of a value. Some values, such as sets, can only be named with a row that has them. */
  nameOf(value: string, row?: CollectionRow): string;
  /** Sorts before the label, for example from Mint to Poor. */
  order?: (value: string, row: CollectionRow) => number;
  /** Tells apart values that happen to have the same label, most helpful first. */
  details?: (row: CollectionRow) => (string | null)[];
  /** Its values say what they are without the name of the field: "Nur Produkte". */
  speaks?: boolean;
}

export interface TextField extends ListField {
  /** text: free text, usually different on every card. option: a manageable list of values. */
  kind: 'text' | 'option';
  read(row: CollectionRow): string | null;
}

export interface OptionsField extends ListField {
  kind: 'options';
  read(row: CollectionRow): readonly string[];
}

/** Filter values are 'true' and 'false'. */
export interface FlagField extends ListField {
  kind: 'flag';
  read(row: CollectionRow): boolean | null;
}

export interface NumberField extends FieldBase {
  kind: 'number' | 'money';
  read(row: CollectionRow): number | null;
  /** Writes a value or a total of this field with its unit. */
  format(value: number): string;
  bucket(value: number): Bucket;
  /** The matching figure for groups and the last line. Null when adding up makes no sense. */
  total: ((totals: Totals) => number | null) | null;
}

export interface DayField extends FieldBase {
  kind: 'day';
  read(row: CollectionRow): Day | null;
  /** The time in milliseconds, where it is known. It puts in order what no sort key tells apart. */
  time?: (row: CollectionRow) => number;
  bucket(value: Day): Bucket;
  /** The field that filters and sorts for this one, when it only offers another grouping. */
  base: FieldId;
}

export type ReportField = TextField | OptionsField | FlagField | NumberField | DayField;
export type FieldKind = ReportField['kind'];

export const isNumeric = (field: ReportField): field is NumberField =>
  field.kind === 'number' || field.kind === 'money';
export const isList = (field: ReportField): field is TextField | OptionsField | FlagField =>
  !isNumeric(field) && field.kind !== 'day';

export type TotalField = NumberField & { total: (totals: Totals) => number | null };

/**
 * Chosen columns that can be added up, apart from the value and the number of cards, which are visible everywhere.
 * Groups and the head of the report show them too: a report about purchases has to say what was paid.
 */
export const totalFields = (columns: readonly ReportField[]): TotalField[] =>
  columns.filter(
    (field): field is TotalField =>
      isNumeric(field) && field.total !== null && field.id !== 'value' && field.id !== 'quantity',
  );

/** What a filter dialog can offer per kind. Any other combination in a saved report is ignored. */
export const FILTER_OPS: Record<FieldKind, readonly Filter['op'][]> = {
  text: ['in', 'notIn', 'known'],
  option: ['in', 'notIn', 'known'],
  options: ['in', 'notIn', 'known'],
  flag: ['in', 'notIn', 'known'],
  number: ['range', 'known'],
  money: ['range', 'known'],
  day: ['days', 'last', 'known'],
};
