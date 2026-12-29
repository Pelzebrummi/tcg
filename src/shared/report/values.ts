import type { CollectionRow } from '../card.ts';
import type { Filter } from './config.ts';
import { isList, isNumeric, NONE, type ReportField } from './field.ts';

const collator = new Intl.Collator('de', { numeric: true });

export interface FieldValue {
  /** Value for filters of the list kinds, else the key of a bucket. NONE for rows without a value. */
  key: string;
  label: string;
  /** Matches exactly the rows with this value. */
  filter: Filter;
  /** Some row with this value. */
  sample: CollectionRow;
}

/** All values of a field that occur in some rows, in the field's own order and with NONE last. */
export interface ValueIndex {
  values: FieldValue[];
  /** For every row the positions of its values in `values`, ascending. Never empty. */
  of: readonly number[][];
}

type Raw = string | number | boolean | null;

const describeValue = (field: ReportField, raw: Raw, sample: CollectionRow): FieldValue & { order: number } => {
  if (raw === null) {
    const id = field.kind === 'day' ? field.base : field.id;
    const filter: Filter = isList(field)
      ? { field: id, op: 'in', values: [NONE] }
      : { field: id, op: 'known', known: false };
    return { key: NONE, label: field.missing, filter, sample, order: Number.POSITIVE_INFINITY };
  }
  if (isList(field)) {
    const key = String(raw);
    return {
      key,
      label: field.nameOf(key, sample),
      filter: { field: field.id, op: 'in', values: [key] },
      sample,
      order: field.order?.(key, sample) ?? 0,
    };
  }
  return { ...(isNumeric(field) ? field.bucket(raw as number) : field.bucket(raw as string)), sample };
};

export const indexValues = (rows: readonly CollectionRow[], field: ReportField): ValueIndex => {
  const found: (FieldValue & { order: number })[] = [];
  const byKey = new Map<string, number>();
  // Rows with the same raw value share one list, so 10,000 rows cost little more than reading them.
  const seen = new Map<Raw, number[]>();

  const place = (raw: Raw, row: CollectionRow): number[] => {
    let places = seen.get(raw);
    if (!places) {
      const value = describeValue(field, raw, row);
      let at = byKey.get(value.key);
      if (at === undefined) {
        at = found.push(value) - 1;
        byKey.set(value.key, at);
      }
      places = [at];
      seen.set(raw, places);
    }
    return places;
  };

  const provisional = rows.map((row) => {
    if (field.kind !== 'options') return place(field.read(row), row);
    const values = field.read(row);
    if (values.length === 0) return place(null, row);
    if (values.length === 1) return place(values[0]!, row);
    return [...new Set(values)].map((value) => place(value, row)[0]!);
  });

  const order = found
    .map((_, at) => at)
    .sort((a, b) => {
      const x = found[a]!;
      const y = found[b]!;
      if (x.key === NONE || y.key === NONE) return x.key === NONE ? 1 : -1;
      return x.order - y.order || collator.compare(x.label, y.label) || (x.key < y.key ? -1 : 1);
    });
  const position: number[] = [];
  order.forEach((at, index) => {
    position[at] = index;
  });
  for (const places of seen.values()) places[0] = position[places[0]!]!;
  const shared = new Set(seen.values());
  return {
    values: order.map((at) => {
      const { key, label, filter, sample } = found[at]!;
      return { key, label, filter, sample };
    }),
    of: provisional.map((places) =>
      shared.has(places) ? places : places.map((at) => position[at]!).sort((a, b) => a - b),
    ),
  };
};

/**
 * Labels for values shown next to each other. Where two would read the same, for example a set in German and in
 * English, the first detail that differs is added.
 */
export const distinctLabels = (values: readonly FieldValue[], field: ReportField): string[] => {
  const details = 'details' in field ? field.details : undefined;
  const labels = values.map((value) => value.label);
  if (!details || new Set(labels).size === labels.length) return labels;
  const extras = values.map((): string[] => []);
  const label = (at: number) => (extras[at]!.length > 0 ? `${labels[at]} (${extras[at]!.join(', ')})` : labels[at]!);
  const table = values.map((value) => details(value.sample));
  for (const column of table[0]!.keys()) {
    for (const twins of Map.groupBy(values.keys(), label).values()) {
      const differs = new Set(twins.map((at) => table[at]![column])).size > 1;
      for (const at of twins) {
        const text = table[at]![column];
        if (differs && text) extras[at]!.push(text);
      }
    }
  }
  return labels.map((_, at) => label(at));
};
