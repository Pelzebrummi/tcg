import type { CollectionRow } from '#shared/card.ts';
import { countKinds, kindsText } from '#shared/counts.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { READY_REPORTS } from '#shared/report/defaults.ts';
import { describeReport } from '#shared/report/describe.ts';
import type { ReportField } from '#shared/report/field.ts';
import { isSame } from '#shared/report/same.ts';

const short = (text: string, longest = 60): string =>
  text.length > longest ? `${text.slice(0, longest - 2).trimEnd()} …` : text;

/** The server does not take longer names. */
export const MAX_NAME = 80;
/** A name for the field in which it can be changed. The ending stays, however long the rest is. */
export const suggestedName = (name: string, ending = ''): string => short(name, MAX_NAME - ending.length) + ending;

const phrasesOf = (config: ReportConfig, fields: readonly ReportField[], rows: readonly CollectionRow[]) => {
  const phrases = describeReport(config, fields, rows);
  return {
    narrowed: phrases.filter(({ part }) => part === 'search' || part === 'filter').map(({ text }) => short(text)),
    grouped: phrases.find(({ part }) => part === 'group')?.text,
  };
};

/** The same cards in the same groups. Sorting and columns do not make it another report. */
const isAlike = (a: ReportConfig, b: ReportConfig): boolean =>
  isSame([a.search, a.filters, a.groupBy], [b.search, b.filters, b.groupBy]);

/** What a report is called that leaves nothing out. */
const nameOfAll = (rows: readonly CollectionRow[]): string => `Alle ${kindsText(countKinds(rows))}`;

/** What a report is called until somebody gives it a name. It follows every change, so it is always true. */
export const describedName = (
  config: ReportConfig,
  fields: readonly ReportField[],
  rows: readonly CollectionRow[],
): string => {
  const ready = READY_REPORTS.find((report) => isAlike(report.config, config));
  if (ready) return ready.name;
  const { narrowed, grouped } = phrasesOf(config, fields, rows);
  if (narrowed.length > 0) return narrowed.length === 1 ? narrowed[0]! : 'Auswertung';
  return grouped?.replace('Gruppiert', 'Wert') ?? nameOfAll(rows);
};

/**
 * What stands above such a report on screen. What is searched for already stands in the search field, and a title that
 * changes with every letter would push the field around.
 */
export const screenTitle = (
  config: ReportConfig,
  fields: readonly ReportField[],
  rows: readonly CollectionRow[],
): string => {
  const name = describedName({ ...config, search: '' }, fields, rows);
  return config.search !== '' && name === nameOfAll(rows) ? 'Auswertung' : name;
};

/** What a saved report contains, in one line. */
export const contentsOf = (
  config: ReportConfig,
  fields: readonly ReportField[],
  rows: readonly CollectionRow[],
): string => {
  const { narrowed, grouped } = phrasesOf(config, fields, rows);
  const parts = narrowed.length > 0 ? narrowed : [nameOfAll(rows)];
  return [...parts, ...(grouped ? [grouped.replace('Gruppiert', 'gruppiert')] : [])].join('; ');
};
