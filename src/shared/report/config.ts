import type { Day } from '../days.ts';

/**
 * Id of a report field: a common one such as `set` or `price`, or a game-specific one written `<game>.<facet>`,
 * for example `pokemon.types`.
 */
export type FieldId = string;

export type Filter =
  | { field: FieldId; op: 'in' | 'notIn'; values: string[] }
  | { field: FieldId; op: 'range'; min: number | null; max: number | null }
  | { field: FieldId; op: 'days'; from: Day | null; to: Day | null }
  /** The last days up to the day of the report. 1 is that day alone. */
  | { field: FieldId; op: 'last'; days: number }
  /** Has a value (true) or has none (false). */
  | { field: FieldId; op: 'known'; known: boolean };

/** Everything that defines a report. Saved as JSON, so new properties must be optional. */
export interface ReportConfig {
  search: string;
  /** All filters must match; within one filter any value is enough. */
  filters: Filter[];
  /** Up to four levels, outermost first. */
  groupBy: FieldId[];
  sort: { field: FieldId; dir: 'asc' | 'desc' }[];
  columns: FieldId[];
}
