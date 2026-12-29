import type { ScanInfo } from '#shared/api.ts';
import type { PrintSummary } from '#shared/card.ts';
import { dayOf } from '#shared/days.ts';
import { printIds, readSummaries } from '../catalog/read.ts';
import type { AppContext } from '../context.ts';
import type { RecognisedPrint, Recognition } from './types.ts';

/** A row of the table `scan`. */
export interface ScanRow {
  id: string;
  user_id: number;
  state: 'waiting' | 'done' | 'failed';
  message: string | null;
  /** StoredResult as JSON, only when done. */
  result: string | null;
  created_at: string;
  /** Set when the card is confirmed. */
  closed_at: string | null;
}

/** Only the keys are kept. Names, pictures and prices are those of the day on which somebody looks at the scan. */
interface StoredResult extends Pick<Recognition, 'certainty' | 'lang'> {
  candidates: Pick<RecognisedPrint, 'printKey' | 'variantKey' | 'numberFits'>[];
}

export const toStored = ({ certainty, lang, candidates }: Recognition): string =>
  JSON.stringify({
    certainty,
    lang,
    candidates: candidates.map(({ printKey, variantKey, numberFits }) => ({ printKey, variantKey, numberFits })),
  } satisfies StoredResult);

/** SQLite takes a limited number of values per query, and hundreds of photos may wait for a confirmation. */
const PRINTS_AT_ONCE = 500;

/** Prints by the key that was asked for, also when the source has renamed them since. */
const readPrints = (ctx: AppContext, userId: number, keys: readonly string[]): Map<string, PrintSummary> => {
  const ids = printIds(ctx.db, [...new Set(keys)]);
  const unique = [...new Set(ids.values())];
  const prints = new Map<string, PrintSummary>();
  for (let i = 0; i < unique.length; i += PRINTS_AT_ONCE)
    for (const print of readSummaries(ctx.db, unique.slice(i, i + PRINTS_AT_ONCE), userId, dayOf(ctx.now())))
      prints.set(print.key, print);
  const keyOf = ctx.db.prepare('SELECT key FROM cat.print WHERE id = ?').pluck();
  for (const [asked, id] of ids) {
    const print = prints.get(keyOf.get(id) as string);
    if (print) prints.set(asked, print);
  }
  return prints;
};

const toInfo = (
  { id, state, message, created_at }: ScanRow,
  result: StoredResult | null,
  prints: ReadonlyMap<string, PrintSummary>,
): ScanInfo => {
  const candidates = new Map<string, ScanInfo['candidates'][number]>();
  for (const { printKey, variantKey, numberFits } of result?.candidates ?? []) {
    const print = prints.get(printKey);
    if (!print || candidates.has(print.key)) continue;
    const known = print.variants.some(({ key }) => key === variantKey);
    candidates.set(print.key, { print, variantKey: known ? variantKey : null, numberFits });
  }
  // The certainty belongs to the best print. Without it, the next one is just a guess.
  const best = result?.candidates[0];
  const certainty = candidates.size === 0 ? 'none' : best && prints.has(best.printKey) ? result!.certainty : 'unsure';
  return {
    id,
    createdAt: created_at,
    state,
    message,
    certainty: result && certainty,
    lang: result?.lang ?? null,
    candidates: [...candidates.values()],
  };
};

/**
 * Scans of a person as the app shows them. A print in another language than the one read from the card needs no
 * exchange here: the recognition has already looked for the same card in that language, see engine/decide.ts.
 */
export const readInfos = (ctx: AppContext, userId: number, rows: readonly ScanRow[]): ScanInfo[] =>
  ctx.db.transaction(() => {
    const results = rows.map(({ result }) => (result ? (JSON.parse(result) as StoredResult) : null));
    const keys = results.flatMap((result) => result?.candidates.map(({ printKey }) => printKey) ?? []);
    const prints = readPrints(ctx, userId, keys);
    return rows.map((row, i) => toInfo(row, results[i]!, prints));
  })();
