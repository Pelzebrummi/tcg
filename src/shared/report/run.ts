import type { CollectionRow } from '../card.ts';
import type { Day } from '../days.ts';
import type { FieldId, Filter, ReportConfig } from './config.ts';
import { isNumeric, NONE, type ReportField, type Totals } from './field.ts';
import { filterRows } from './filter.ts';
import { columnsFor } from './kind.ts';
import { totalsOf } from './totals.ts';
import { distinctLabels, indexValues } from './values.ts';

export const MAX_LEVELS = 4;

export interface Group {
  /** Unique among its siblings. */
  key: string;
  label: string;
  field: ReportField;
  totals: Totals;
  /** Part of the value of the parent group and of the whole report, 0 to 1. Null without a value. */
  shareOfParent: number | null;
  shareOfAll: number | null;
  /** All rows of the group in the order of the report, each of them once. */
  rows: CollectionRow[];
  /** Groups of the next level, empty on the last one. */
  children: Group[];
  /** Added to the filters of the report and of the groups above, it leads to exactly these rows. */
  filter: Filter;
}

export interface ReportResult {
  rows: CollectionRow[];
  totals: Totals;
  /**
   * Empty without grouping. A card with two types is in both groups, so their figures can add up to more than the total,
   * which counts it once.
   */
  groups: Group[];
  /** The fields behind config.groupBy and config.columns, without unknown ones and those that would stay empty. */
  levels: ReportField[];
  columns: ReportField[];
}

type Direction = 'asc' | 'desc';
type Fields = ReadonlyMap<FieldId, ReportField>;

/** Missing values come last in both directions. */
const compareNumbers = (a: number | null, b: number | null, dir: Direction): number => {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return dir === 'asc' ? a - b : b - a;
};

/** One comparable number per row. Texts become their position in the sorted list of values. */
const sortKeys = (rows: readonly CollectionRow[], field: ReportField): (number | null)[] => {
  if (isNumeric(field)) return rows.map((row) => field.read(row));
  if (field.kind === 'day') {
    return rows.map((row) => {
      const day = field.read(row);
      return day === null ? null : Number(day.replaceAll('-', ''));
    });
  }
  const { values, of } = indexValues(rows, field);
  return of.map(([first]) => (values[first!]!.key === NONE ? null : first!));
};

const sortRows = (rows: CollectionRow[], config: ReportConfig, fields: Fields): CollectionRow[] => {
  const chosen = config.sort.flatMap(({ field: id, dir }) => {
    const field = fields.get(id);
    return field?.can.sort ? [{ field, dir }] : [];
  });
  if (chosen.length === 0) return rows;
  const keys = [
    ...chosen.map(({ field, dir }) => ({ of: sortKeys(rows, field), dir })),
    ...chosen.flatMap(({ field, dir }) =>
      field.kind === 'day' && field.time ? [{ of: rows.map(field.time), dir }] : [],
    ),
  ];
  const compare = (a: number, b: number) => {
    for (const { of, dir } of keys) {
      const result = compareNumbers(of[a]!, of[b]!, dir);
      if (result !== 0) return result;
    }
    return a - b;
  };
  return [...rows.keys()].sort(compare).map((at) => rows[at]!);
};

/**
 * Groups follow the first sort key that says something about them: their own field or a figure they have a total of.
 * Otherwise the most valuable group comes first.
 */
const groupOrder = (level: ReportField, config: ReportConfig, fields: Fields) => {
  const own = level.kind === 'day' ? level.base : level.id;
  type Entry = { at: number; missing: boolean; totals: Totals };
  const byValue = (a: Entry, b: Entry) => compareNumbers(a.totals.value, b.totals.value, 'desc') || a.at - b.at;
  for (const { field: id, dir } of config.sort) {
    const field = fields.get(id);
    if (!field?.can.sort) continue;
    if (id === own) {
      const position = (entry: Entry) => (entry.missing ? null : entry.at);
      return (a: Entry, b: Entry) => compareNumbers(position(a), position(b), dir);
    }
    const total = isNumeric(field) ? field.total : null;
    if (total) return (a: Entry, b: Entry) => compareNumbers(total(a.totals), total(b.totals), dir) || byValue(a, b);
  }
  return byValue;
};

const knownFields = (ids: readonly FieldId[], fields: Fields, use: 'group' | 'column'): ReportField[] =>
  [...new Set(ids)].flatMap((id) => {
    const field = fields.get(id);
    return field?.can[use] ? [field] : [];
  });

/** Part of a value. A group without any price has none, which is not the same as 0 percent. */
const share = (part: number | null, whole: number | null): number | null =>
  part === null || !whole ? null : part / whole;

/** Filters, sorts, groups and adds up, as of the given day. The app, the PDF and the CSV all show what this returns. */
export const runReport = (
  rows: readonly CollectionRow[],
  config: ReportConfig,
  allFields: readonly ReportField[],
  today?: Day,
): ReportResult => {
  const fields: Fields = new Map(allFields.map((field) => [field.id, field]));
  const found = sortRows(filterRows(rows, config, allFields, { today }), config, fields);
  const totals = totalsOf(found);
  const levels = knownFields(config.groupBy, fields, 'group').slice(0, MAX_LEVELS);
  const plans = levels.map((field) => ({
    field,
    index: indexValues(found, field),
    order: groupOrder(field, config, fields),
  }));

  const groupsOf = (members: readonly number[], depth: number, parent: Totals): Group[] => {
    const plan = plans[depth];
    if (!plan) return [];
    const { field, index, order } = plan;
    const buckets = new Map<number, number[]>();
    for (const member of members) {
      for (const at of index.of[member]!) {
        const bucket = buckets.get(at);
        if (bucket) bucket.push(member);
        else buckets.set(at, [member]);
      }
    }
    const entries = [...buckets].map(([at, inside]) => {
      const own = inside.map((member) => found[member]!);
      return { at, inside, rows: own, totals: totalsOf(own), missing: index.values[at]!.key === NONE };
    });
    entries.sort(order);
    const values = entries.map(({ at }) => index.values[at]!);
    const labels = distinctLabels(values, field);
    return entries.map((entry, i) => ({
      key: values[i]!.key,
      label: labels[i]!,
      field,
      totals: entry.totals,
      shareOfParent: share(entry.totals.value, parent.value),
      shareOfAll: share(entry.totals.value, totals.value),
      rows: entry.rows,
      children: groupsOf(entry.inside, depth + 1, entry.totals),
      filter: values[i]!.filter,
    }));
  };

  return {
    rows: found,
    totals,
    groups: groupsOf([...found.keys()], 0, totals),
    levels,
    columns: knownFields(columnsFor(config, config.columns), fields, 'column'),
  };
};
