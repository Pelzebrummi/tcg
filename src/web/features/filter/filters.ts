import { useMemo } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { countKinds } from '#shared/counts.ts';
import type { FieldId, Filter, ReportConfig } from '#shared/report/config.ts';
import type { ReportField } from '#shared/report/field.ts';
import { reportFields } from '#shared/report/fields.ts';
import { filterRows } from '#shared/report/filter.ts';
import { useGames } from '../../app/queries.ts';

/** All fields of the evaluation for the games of this server. */
export const useReportFields = (): ReportField[] => {
  const games = useGames();
  return useMemo(() => reportFields(games), [games]);
};

export const filterOf = (config: ReportConfig, field: FieldId): Filter | undefined =>
  config.filters.find((filter) => filter.field === field);

/** Replaces everything set for the field. Null takes it away. A changed filter keeps its place among the others. */
export const withFilter = (config: ReportConfig, field: FieldId, filter: Filter | null): ReportConfig => {
  const at = config.filters.findIndex((other) => other.field === field);
  const filters = config.filters.filter((other) => other.field !== field);
  if (filter) filters.splice(at < 0 ? filters.length : Math.min(at, filters.length), 0, filter);
  return { ...config, filters };
};

/** How many pieces of either kind match search and filters. */
export const countPieces = (rows: readonly CollectionRow[], config: ReportConfig, fields: readonly ReportField[]) =>
  countKinds(filterRows(rows, config, fields));

export interface FieldSection {
  title: string;
  fields: ReportField[];
}
export type FieldUse = keyof ReportField['can'];

/** What the card is. With products among the cards it gets a name that fits both. */
const ABOUT_CARD = 'Karte';
const ABOUT_BOTH = 'Merkmale';

const SECTIONS: [title: string, ids: FieldId[]][] = [
  [
    ABOUT_CARD,
    [
      ...['game', 'kind', 'product', 'lang', 'set', 'series', 'name', 'number'],
      ...['rarity', 'category', 'artist', 'released'],
    ],
  ],
  ['Dein Exemplar', ['variant', 'finish', 'edition', 'condition', 'grading', 'location', 'quantity', 'photo', 'note']],
  ['Wert', ['price', 'value', 'change30', 'change7', 'ownPrice', 'priceOrigin', 'priceFlag', 'priceDay']],
  ['Kauf', ['paid', 'paidTotal', 'gain', 'gainPercent', 'paidOn', 'paidYear', 'addedAt', 'addedYear']],
];

/** Left out for every purpose as long as they say the same about everything: whoever has only cards never sees them. */
const ABOUT_PRODUCTS: FieldId[] = ['kind', 'product'];

/** Whether the field tells the cards of the collection apart at all. */
const tellsApart = (field: ReportField, rows: readonly CollectionRow[]): boolean => {
  const read = (row: CollectionRow) => {
    const value = field.read(row);
    return Array.isArray(value) ? value.join('|') : value;
  };
  const first = rows[0] && read(rows[0]);
  return rows.some((row) => read(row) !== first);
};

/**
 * The fields for one purpose in a sensible order, with the ones of each game under its name. For filters only those
 * that make a difference in this collection, for other purposes that holds only for the ones about products.
 */
export const fieldSections = (
  fields: readonly ReportField[],
  use: FieldUse,
  rows: readonly CollectionRow[],
  gameNames: Record<string, string>,
  /** Stay visible in any case. */
  chosen: readonly FieldId[] = [],
): FieldSection[] => {
  const present = new Set(rows.map(({ game }) => game));
  const isOffered = (field: ReportField) =>
    field.can[use] &&
    (chosen.includes(field.id) ||
      ((field.game === null || present.has(field.game)) &&
        ((use !== 'filter' && !ABOUT_PRODUCTS.includes(field.id)) || tellsApart(field, rows))));
  const byId = new Map(fields.map((field) => [field.id, field]));
  const sections = SECTIONS.map(([title, ids]) => ({ title, fields: ids.flatMap((id) => byId.get(id) ?? []) }));
  const facets = [
    ...Map.groupBy(
      fields.filter(({ game }) => game !== null),
      ({ game }) => game!,
    ),
  ].map(([game, own]) => ({ title: gameNames[game] ?? game, fields: own }));
  sections.splice(1, 0, ...facets);
  const hasProducts = rows.some(({ product }) => product);
  return sections
    .map(({ title, fields: all }) => ({
      title: title === ABOUT_CARD && hasProducts ? ABOUT_BOTH : title,
      fields: all.filter(isOffered),
    }))
    .filter(({ fields: offered }) => offered.length > 0);
};
