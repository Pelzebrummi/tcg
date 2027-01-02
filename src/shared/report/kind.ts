import type { Kind } from '../products.ts';
import type { FieldId, Filter, ReportConfig } from './config.ts';

export const KIND_FIELD: FieldId = 'kind';

/** What a report is limited to: only cards, only products, or null for both. */
export const kindOf = ({ filters }: Pick<ReportConfig, 'filters'>): Kind | null => {
  const [filter, another] = filters.filter(({ field }) => field === KIND_FIELD);
  if (!filter || another || (filter.op !== 'in' && filter.op !== 'notIn')) return null;
  const [value, second] = filter.values;
  if (second !== undefined || (value !== 'card' && value !== 'product')) return null;
  return filter.op === 'in' ? value : value === 'card' ? 'product' : 'card';
};

/** The same report for only cards, only products or both. */
export const withKind = (config: ReportConfig, kind: Kind | null): ReportConfig => {
  const wanted: Filter[] = kind ? [{ field: KIND_FIELD, op: 'in', values: [kind] }] : [];
  const at = config.filters.findIndex(({ field }) => field === KIND_FIELD);
  const others = config.filters.filter(({ field }) => field !== KIND_FIELD);
  return { ...config, filters: others.toSpliced(at < 0 ? others.length : at, 0, ...wanted) };
};
