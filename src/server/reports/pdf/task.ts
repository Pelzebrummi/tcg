import type { HistoryPoint, Settings } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import type { Day } from '#shared/days.ts';
import type { GameMeta } from '#shared/game.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import type { Phrase } from '#shared/report/describe.ts';

/** Everything the process that writes the PDF has to know. */
export interface PdfTask {
  title: string;
  day: Day;
  config: ReportConfig;
  phrases: Phrase[];
  /** The cards of the report. */
  rows: CollectionRow[];
  /** Their value on every recorded day. */
  history: HistoryPoint[];
  games: GameMeta[];
  factors: Settings['factors'];
}
