import type { CollectionRow } from '../card.ts';
import { addDays, type Day, dayOf } from '../days.ts';
import { searchWords } from '../products.ts';
import { fold, shortNumber } from '../text.ts';
import type { FieldId, Filter, ReportConfig } from './config.ts';
import { FILTER_OPS, NONE, type ReportField } from './field.ts';

const isEmpty = (filter: Filter): boolean => {
  switch (filter.op) {
    case 'range':
      return filter.min === null && filter.max === null;
    case 'days':
      return filter.from === null && filter.to === null;
    case 'in':
    case 'notIn':
      return filter.values.length === 0;
    default:
      return false;
  }
};

/**
 * The filters that have an effect. Left out are unfinished ones without any value or limit, and those for a field or an
 * operation that does not exist (any more).
 */
export const activeFilters = (
  config: ReportConfig,
  fields: readonly ReportField[],
): { filter: Filter; field: ReportField; index: number }[] =>
  config.filters.flatMap((filter, index) => {
    const field = fields.find((f) => f.id === filter.field);
    if (!field?.can.filter || !FILTER_OPS[field.kind].includes(filter.op)) return [];
    return isEmpty(filter) ? [] : [{ filter, field, index }];
  });

/** Nothing narrows the report down, so it contains the collection as it is, whatever comes and goes. */
export const isUnfiltered = (config: ReportConfig, fields: readonly ReportField[]): boolean =>
  config.search.trim() === '' && activeFilters(config, fields).length === 0;

type Test = (row: CollectionRow) => boolean;

const testOf = (filter: Filter, field: ReportField, today: Day): Test => {
  switch (filter.op) {
    case 'known':
      return field.kind === 'options'
        ? (row) => field.read(row).length > 0 === filter.known
        : (row) => (field.read(row) !== null) === filter.known;
    case 'range': {
      const min = filter.min ?? Number.NEGATIVE_INFINITY;
      const max = filter.max ?? Number.POSITIVE_INFINITY;
      return (row) => {
        const value = field.read(row);
        return typeof value === 'number' && value >= min && value <= max;
      };
    }
    case 'days': {
      const { from, to } = filter;
      return (row) => {
        const value = field.read(row);
        return typeof value === 'string' && (from === null || value >= from) && (to === null || value <= to);
      };
    }
    case 'last':
      return testOf({ field: filter.field, op: 'days', from: addDays(today, 1 - filter.days), to: null }, field, today);
    default: {
      const wanted = new Set(filter.values);
      const included: Test =
        field.kind === 'options'
          ? (row) => {
              const values = field.read(row);
              return values.length === 0 ? wanted.has(NONE) : values.some((value) => wanted.has(value));
            }
          : (row) => wanted.has(String(field.read(row) ?? NONE));
      return filter.op === 'in' ? included : (row) => !included(row);
    }
  }
};

/** The same rows are searched again with every letter typed. Rows are never changed in place. */
const haystacks = new WeakMap<CollectionRow, string>();

/** Cards print "Mega-Lohgock ex", people write "mega lohgock-ex", and "Ho-Oh" is often written "hooh". */
const spaced = (text: string): string => text.replaceAll('-', ' ').trim();
const joined = (text: string): string => (text.includes('-') ? text.replaceAll('-', '') : '');

/** Every word must occur somewhere on the card or in the owner's notes. */
const searchTest = (search: string): Test | null => {
  const words = fold(search).split(' ').map(spaced).filter(Boolean);
  if (words.length === 0) return null;
  // Folding is slow, and sets, artists and variants repeat a lot.
  const folded = new Map<string, string>();
  const foldOnce = (text: string): string => {
    let result = folded.get(text);
    if (result === undefined) {
      result = spaced(fold(text));
      folded.set(text, result);
    }
    return result;
  };
  const haystack = (row: CollectionRow): string => {
    let text = haystacks.get(row);
    if (text === undefined) {
      const { name, nameAlt, set, number } = row;
      const parts = [name, nameAlt, joined(name), nameAlt && joined(nameAlt), set.name, set.nameAlt, set.code, number];
      parts.push(number && shortNumber(number), row.rarity, row.variant, row.artist, row.location, row.note);
      parts.push(row.grader, row.grade);
      if (row.product) parts.push(...searchWords(row.product));
      text = parts.map((part) => (part ? foldOnce(part) : '')).join('|');
      haystacks.set(row, text);
    }
    return text;
  };
  return (row) => {
    const text = haystack(row);
    return words.every((word) => text.includes(word));
  };
};

export interface FilterOptions {
  /** Leaves out the filters of this field. */
  except?: FieldId;
  /** The day from which "the last 30 days" are counted. */
  today?: Day;
}

/** Rows that match the search and all filters. */
export const filterRows = (
  rows: readonly CollectionRow[],
  config: ReportConfig,
  fields: readonly ReportField[],
  { except, today = dayOf(new Date()) }: FilterOptions = {},
): CollectionRow[] => {
  const tests = activeFilters(config, fields)
    .filter(({ field }) => field.id !== except)
    .map(({ filter, field }) => testOf(filter, field, today));
  const search = searchTest(config.search);
  if (search) tests.push(search);
  return rows.filter((row) => tests.every((matches) => matches(row)));
};
