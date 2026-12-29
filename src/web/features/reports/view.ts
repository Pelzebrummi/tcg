import type { FieldId, Filter, ReportConfig } from '#shared/report/config.ts';
import { isNumeric, type ReportField } from '#shared/report/field.ts';
import { type Group, MAX_LEVELS } from '#shared/report/run.ts';

/** A part of the report one has gone into, usually a group. */
export interface OpenedPart {
  label: string;
  /** Is also among the filters of the report. Null when all cards stayed. */
  filter: Filter | null;
  /** The levels that were left behind. */
  levels: readonly FieldId[];
}

/** One screen of the evaluation. All of it is in the address. */
export interface View {
  /** Decides alone which cards are visible and how. */
  config: ReportConfig;
  /** The way into the report, outermost part first. */
  opened: readonly OpenedPart[];
  /** What the report was called when one went into its first part. */
  name: string | null;
  /** Id of the saved report it started with. */
  saved: number | null;
}

export const viewOf = (config: ReportConfig, saved: number | null = null): View => ({
  config,
  opened: [],
  name: null,
  saved,
});

/** The same text for the same settings. The server may send properties in another order. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, part: unknown) =>
    part !== null && typeof part === 'object' && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );
export const isSame = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

const enter = (view: View, part: OpenedPart, name: string): View => ({
  ...view,
  config: {
    ...view.config,
    filters: [...view.config.filters, ...(part.filter ? [part.filter] : [])],
    groupBy: view.config.groupBy.slice(part.levels.length),
  },
  opened: [...view.opened, part],
  name: view.opened.length > 0 ? view.name : name,
});

/**
 * Goes into a group of the first level: only its cards stay, and the next level becomes the first. `name` is what the
 * report is called on the screen one leaves.
 */
export const openGroup = (view: View, group: Pick<Group, 'field' | 'label' | 'filter'>, name: string): View => {
  const { groupBy } = view.config;
  const { field, label, filter } = group;
  return enter(view, { label, filter, levels: groupBy.slice(0, groupBy.indexOf(field.id) + 1) }, name);
};

/** Shows what is missing in the value, in the same groups. */
export const openWithoutPrice = (view: View, name: string): View =>
  enter(view, { label: 'Ohne Preis', filter: { field: 'price', op: 'known', known: false }, levels: [] }, name);

/** Shows all cards of the groups at once. */
export const openCards = (view: View, name: string): View =>
  enter(view, { label: 'Einzelne Karten', filter: null, levels: view.config.groupBy }, name);

/** Goes out again until only `depth` parts are open. Everything else that was changed inside stays. */
export const closeParts = (view: View, depth: number): View => {
  const left = view.opened.slice(depth);
  const filters = [...view.config.filters];
  for (const { filter } of left) {
    const at = filters.findLastIndex((other) => isSame(other, filter));
    if (at >= 0) filters.splice(at, 1);
  }
  const groupBy = [...left.flatMap(({ levels }) => levels), ...view.config.groupBy].slice(0, MAX_LEVELS);
  return {
    ...view,
    config: { ...view.config, filters, groupBy },
    opened: view.opened.slice(0, depth),
    name: depth > 0 ? view.name : null,
  };
};

/** Changes the report. A part whose filter was changed or taken away is no longer on the way. */
export const withConfig = (view: View, config: ReportConfig): View => {
  const opened = view.opened.filter(({ filter }) =>
    filter ? config.filters.some((other) => isSame(other, filter)) : config.groupBy.length === 0,
  );
  return { ...view, config, opened, name: opened.length > 0 ? view.name : null };
};

/** Largest and newest first, names from A to Z. */
export const usualDirection = (field: ReportField): 'asc' | 'desc' =>
  isNumeric(field) || field.kind === 'day' ? 'desc' : 'asc';

/**
 * What a click on the head of a column does: sort by it, with the second click the other way round. With `add` the
 * column decides between rows that are equal in the ones before.
 */
export const sortBy = (config: ReportConfig, field: ReportField, add = false): ReportConfig => {
  const known = config.sort.find((key) => key.field === field.id);
  const turned = { field: field.id, dir: known?.dir === 'desc' ? ('asc' as const) : ('desc' as const) };
  const fresh = { field: field.id, dir: usualDirection(field) };
  if (add) {
    const sort = known ? config.sort.map((key) => (key === known ? turned : key)) : [...config.sort, fresh];
    return { ...config, sort };
  }
  return { ...config, sort: [known && known === config.sort[0] ? turned : fresh] };
};
