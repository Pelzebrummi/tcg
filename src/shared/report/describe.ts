import type { CollectionRow } from '../card.ts';
import { formatDay } from '../days.ts';
import type { Filter, ReportConfig } from './config.ts';
import { isList, isNumeric, NONE, type ReportField } from './field.ts';
import { activeFilters } from './filter.ts';
import { KIND_FIELD, kindOf } from './kind.ts';
import { distinctLabels, indexValues } from './values.ts';

export interface Phrase {
  part: 'search' | 'filter' | 'group' | 'sort';
  /** Position in config.filters, so that a chip can remove its filter. 0 for the other parts. */
  index: number;
  text: string;
}

const span = (label: string, from: string | null, to: string | null, since: string): string => {
  if (from === to) return `${label}: ${from}`;
  if (from === null) return `${label} bis ${to}`;
  return to === null ? `${label} ${since} ${from}` : `${label} ${from} bis ${to}`;
};

const describeList = (field: ReportField, filter: Filter, rows: readonly CollectionRow[]): string => {
  if (!('values' in filter) || !isList(field)) return field.label;
  const not = filter.op === 'notIn';
  if (filter.values.every((value) => value === NONE)) return not ? field.present : field.missing;
  const { values } = indexValues(rows, field);
  const labels = distinctLabels(values, field);
  const names = new Map(values.map((value, at) => [value.key, labels[at]!]));
  const nameOf = (value: string) => {
    if (value === NONE) return 'ohne Angabe';
    if (field.kind === 'flag') return value === 'true' ? 'ja' : 'nein';
    return names.get(value) ?? field.nameOf(value);
  };
  const chosen = filter.values.map(nameOf).join(', ');
  if (field.speaks) return `${not ? 'Ohne' : 'Nur'} ${chosen}`;
  return `${field.label}${not ? ' nicht' : ''}: ${chosen}`;
};

const describeFilter = (field: ReportField, filter: Filter, rows: readonly CollectionRow[]): string => {
  switch (filter.op) {
    case 'known':
      return filter.known ? field.present : field.missing;
    case 'days':
      return span(field.label, filter.from && formatDay(filter.from), filter.to && formatDay(filter.to), 'seit');
    case 'last':
      return `${field.label} ${filter.days === 1 ? 'heute' : `in den letzten ${filter.days} Tagen`}`;
    case 'range': {
      if (!isNumeric(field)) return field.label;
      const { min, max } = filter;
      if (field.kind === 'money' && min === 1 && max === null) return `${field.label} über 0 €`;
      if (field.kind === 'money' && max === -1 && min === null) return `${field.label} unter 0 €`;
      return span(field.label, min === null ? null : field.format(min), max === null ? null : field.format(max), 'ab');
    }
    default:
      return describeList(field, filter, rows);
  }
};

/** A report in short German phrases. `rows` is the whole collection; some values, such as sets, get their name from it. */
export const describeReport = (
  config: ReportConfig,
  fields: readonly ReportField[],
  rows: readonly CollectionRow[],
): Phrase[] => {
  const phrases: Phrase[] = [];
  const search = config.search.trim();
  if (search) phrases.push({ part: 'search', index: 0, text: `Suche: „${search}“` });
  // Where there are only cards, nobody has to read that only cards are meant.
  const isIdle = kindOf(config) === 'card' && !rows.some(({ product }) => product);
  for (const { filter, field, index } of activeFilters(config, fields)) {
    if (isIdle && field.id === KIND_FIELD) continue;
    phrases.push({ part: 'filter', index, text: describeFilter(field, filter, rows) });
  }
  const levels = config.groupBy.flatMap((id) => fields.find((f) => f.id === id && f.can.group)?.label ?? []);
  if (levels.length > 0) phrases.push({ part: 'group', index: 0, text: `Gruppiert nach ${levels.join(', ')}` });
  const keys = config.sort.flatMap(({ field: id, dir }) => {
    const field = fields.find((f) => f.id === id && f.can.sort);
    return field ? `${field.label}${dir === 'desc' ? ' (absteigend)' : ''}` : [];
  });
  if (keys.length > 0) phrases.push({ part: 'sort', index: 0, text: `Sortiert nach ${keys.join(', ')}` });
  return phrases;
};
