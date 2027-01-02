import type { Kind } from '../products.ts';
import type { FieldId, Filter, ReportConfig } from './config.ts';
import { NONE } from './field.ts';

export const KIND_FIELD: FieldId = 'kind';

/** What a report is limited to: only cards, only products, or null for both. */
export const kindOf = ({ filters }: Pick<ReportConfig, 'filters'>): Kind | null => {
  const [filter, another] = filters.filter(({ field }) => field === KIND_FIELD);
  if (!filter || another || (filter.op !== 'in' && filter.op !== 'notIn')) return null;
  const [value, second] = filter.values;
  if (second !== undefined || (value !== 'card' && value !== 'product')) return null;
  return filter.op === 'in' ? value : value === 'card' ? 'product' : 'card';
};

/** Whether cards are ruled out, by asking for products or for some of their types. */
export const isOnlyProducts = (config: Pick<ReportConfig, 'filters'>): boolean =>
  kindOf(config) === 'product' ||
  config.filters.some((filter) => {
    if (filter.field !== 'product') return false;
    if (filter.op === 'known') return filter.known;
    // A card has no type.
    if (filter.op === 'in') return filter.values.length > 0 && !filter.values.includes(NONE);
    return filter.op === 'notIn' && filter.values.includes(NONE);
  });

/** Empty for every product. */
const ONLY_CARDS: readonly FieldId[] = ['number', 'rarity', 'category', 'artist', 'finish', 'edition', 'grading'];

/** The chosen columns without those that only cards fill. The variant of a product is nothing but its type. */
export const columnsFor = (config: Pick<ReportConfig, 'filters'>, columns: readonly FieldId[]): readonly FieldId[] => {
  if (!isOnlyProducts(config)) return columns;
  const filled = columns.filter((id) => !ONLY_CARDS.includes(id)).map((id) => (id === 'variant' ? 'product' : id));
  return filled.length > 0 ? [...new Set(filled)] : columns;
};

/** The same report for only cards, only products or both. */
export const withKind = (config: ReportConfig, kind: Kind | null): ReportConfig => {
  const wanted: Filter[] = kind ? [{ field: KIND_FIELD, op: 'in', values: [kind] }] : [];
  const at = config.filters.findIndex(({ field }) => field === KIND_FIELD);
  const others = config.filters.filter(({ field }) => field !== KIND_FIELD);
  return { ...config, filters: others.toSpliced(at < 0 ? others.length : at, 0, ...wanted) };
};
