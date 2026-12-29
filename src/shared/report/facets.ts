import type { CollectionRow } from '../card.ts';
import type { Day } from '../days.ts';
import type { FieldId, ReportConfig } from './config.ts';
import { isList, isNumeric, NONE, type ReportField } from './field.ts';
import { activeFilters, filterRows } from './filter.ts';
import { distinctLabels, indexValues } from './values.ts';

export interface FacetValue {
  /** Goes into the values of a filter. NONE stands for rows without a value. */
  key: string;
  label: string;
  pieces: number;
  /** Null when none of the pieces has a price. */
  value: number | null;
}

/** What a filter dialog offers for one field. `missing` counts the pieces without a value. */
export type Facet =
  | { kind: 'values'; values: FacetValue[] }
  | { kind: 'range'; min: number | null; max: number | null; missing: number }
  | { kind: 'days'; from: Day | null; to: Day | null; missing: number };

const limits = <T extends number | string>(rows: readonly CollectionRow[], read: (row: CollectionRow) => T | null) => {
  let min: T | null = null;
  let max: T | null = null;
  let missing = 0;
  for (const row of rows) {
    const value = read(row);
    if (value === null) missing += row.quantity;
    else {
      if (min === null || value < min) min = value;
      if (max === null || value > max) max = value;
    }
  }
  return { min, max, missing };
};

/**
 * Choices for the filter of one field among the rows that match everything else in the report, so ticking a second
 * value is possible. Null for a field that cannot be filtered.
 */
export const facetCounts = (
  rows: readonly CollectionRow[],
  config: ReportConfig,
  fields: readonly ReportField[],
  id: FieldId,
): Facet | null => {
  const field = fields.find((f) => f.id === id);
  if (!field?.can.filter) return null;
  const found = filterRows(rows, config, fields, { except: id });

  if (isNumeric(field)) return { kind: 'range', ...limits(found, field.read) };
  if (!isList(field)) {
    const { min, max, missing } = limits(found, field.read);
    return { kind: 'days', from: min, to: max, missing };
  }

  // Labels come from the whole collection, so they do not change while filtering.
  const { values, of } = indexValues(rows, field);
  const labels = distinctLabels(values, field);
  const counted = values.map(() => ({ pieces: 0, priced: 0, value: 0 }));
  const matching = new Set(found);
  rows.forEach((row, i) => {
    if (!matching.has(row)) return;
    for (const at of of[i]!) {
      const sum = counted[at]!;
      sum.pieces += row.quantity;
      if (row.price.value === null) continue;
      sum.priced += row.quantity;
      sum.value += row.price.value * row.quantity;
    }
  });

  const ticked = new Set(
    activeFilters(config, fields).flatMap(({ filter }) =>
      filter.field === id && (filter.op === 'in' || filter.op === 'notIn') ? filter.values : [],
    ),
  );
  const result: FacetValue[] = [];
  let none: FacetValue | null = null;
  values.forEach(({ key }, at) => {
    const { pieces, priced, value } = counted[at]!;
    const wanted = ticked.delete(key);
    if (pieces === 0 && !wanted) return;
    const entry = { key, label: labels[at]!, pieces, value: pieces > 0 && priced === 0 ? null : value };
    if (key === NONE) none = entry;
    else result.push(entry);
  });
  // Ticked values that no card has any more stay visible, otherwise nobody could untick them.
  for (const key of ticked) {
    const entry = { key, label: key === NONE ? field.missing : field.nameOf(key), pieces: 0, value: 0 };
    if (key === NONE) none = entry;
    else result.push(entry);
  }
  return { kind: 'values', values: none ? [...result, none] : result };
};
