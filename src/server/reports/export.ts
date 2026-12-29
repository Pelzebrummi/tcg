import type { ExportRequest } from '#shared/api.ts';
import { dayOf } from '#shared/days.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { DEFAULT_COLUMNS } from '#shared/report/defaults.ts';
import { describeReport } from '#shared/report/describe.ts';
import type { ReportField } from '#shared/report/field.ts';
import { isUnfiltered } from '#shared/report/filter.ts';
import { runReport } from '#shared/report/run.ts';
import { valueHistory } from '../collection/history.ts';
import { listCollection } from '../collection/service.ts';
import type { AppContext } from '../context.ts';
import { getSettings } from '../settings/service.ts';
import { writeCsv } from './csv.ts';
import { fileName } from './file-name.ts';
import { printPdf } from './pdf/print.ts';

export interface ExportedFile {
  name: string;
  type: string;
  body: Buffer;
}

/** A file needs columns, also when the report was saved with fields that no longer exist. */
const withColumns = (config: ReportConfig, fields: readonly ReportField[]): ReportConfig =>
  fields.some(({ id, can }) => can.column && config.columns.includes(id))
    ? config
    : { ...config, columns: [...DEFAULT_COLUMNS.pdf] };

/** Writes a report as a file, from the same calculation as the screen. The signal ends the work. */
export const exportReport = async (
  ctx: AppContext,
  fields: readonly ReportField[],
  userId: number,
  { title, format, config: wanted }: ExportRequest,
  signal: AbortSignal,
): Promise<ExportedFile> => {
  const day = dayOf(ctx.now());
  const name = fileName(title, day, format);
  const all = listCollection(ctx, userId);
  const config = withColumns(wanted, fields);
  const report = runReport(all, config, fields, day);
  if (format === 'csv') return { name, type: 'text/csv; charset=utf-8', body: writeCsv(report) };

  // Without a filter the history also has the cards that left the collection since, like the one on the screen.
  const entryIds = isUnfiltered(config, fields) ? null : report.rows.map(({ id }) => id);
  const wantedRows = new Set(report.rows);
  const task = {
    title,
    day,
    config,
    phrases: describeReport(config, fields, all),
    // In their first order. The document sorts them itself, and it must come to the same result.
    rows: all.filter((row) => wantedRows.has(row)),
    history: await valueHistory(ctx, userId, { entryIds, from: null }),
    games: ctx.games.map(({ meta }) => meta),
    factors: getSettings(ctx.db, userId).factors,
  };
  return { name, type: 'application/pdf', body: await printPdf(task, signal) };
};
