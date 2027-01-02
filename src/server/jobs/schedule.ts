import { addDays, berlinTime, type Day, dayNumber, dayOf, daysBetween } from '#shared/days.ts';
import { snapshotDay } from '../collection/snapshot.ts';
import type { AppContext } from '../context.ts';
import { countPrints } from '../db/catalog-writer.ts';
import { pruneImages } from '../images/cache.ts';
import { log } from '../log.ts';
import { lastBackup } from './backup.ts';
import { readCatalogInfo, readPricesInfo } from './info.ts';
import type { JobId } from './types.ts';

/** Berlin time. The first is the daily run, the others fetch what is still missing then. */
const RUNS = ['04:30', '05:30', '07:30', '09:30', '12:30'];
/** Minutes after the start for another attempt, because after a power cut the router often needs longer than the server. */
const AFTER_START = [15, 60, 180];
const CATALOG_DAYS = 7;
const IMAGE_CACHE_BYTES = 4 * 1024 ** 3;

/** The latest planned run at a point in time. Before 04:30 that is the last one of the day before. */
const latestRun = (now: Date): { day: Day; time: string } => {
  const { day, hour, minute } = berlinTime(now);
  const clock = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const time = RUNS.findLast((run) => run <= clock);
  return time ? { day, time } : { day: addDays(day, -1), time: RUNS.at(-1)! };
};

/** What is missing for the run of a day, in the order it should be fetched. */
const dueJobs = ({ db, games, paths, jobs, now }: AppContext, day: Day, isStart: boolean): JobId[] => {
  // What has a later day than this was noted while the clock was ahead, and does not count.
  const today = dayOf(now());
  const failed = new Set(jobs.states().flatMap(({ id, state }) => (state === 'failed' ? id : [])));
  const catalogs: JobId[] = [];
  const outdated: JobId[] = [];
  const values: JobId[] = [];
  const due: JobId[] = [];
  // The model also has to be checked after an update of the app, which always is a start.
  if (isStart || failed.has('assets')) due.push('assets');
  if (failed.has('fingerprints')) due.push('fingerprints');
  for (const { meta, prices, catalog: source } of games) {
    const catalog = readCatalogInfo(db, meta.id);
    const revision = `${source.revision}/`;
    // What the last import had to leave out is hopefully back the next day.
    const days = catalog?.version === revision ? 1 : CATALOG_DAYS;
    // Another revision: an update of the app makes something else of the same source. Nobody has to ask the source.
    if (!catalog?.version.startsWith(revision) || countPrints(db, meta.id) === 0) {
      catalogs.push(`catalog:${meta.id}`);
    } else if (catalog.checked > today || daysBetween(catalog.checked, day) >= days) {
      outdated.push(`catalog:${meta.id}`);
    }
    const priceDay = readPricesInfo(db, meta.id)?.day ?? '';
    if ((prices.cardmarket || prices.tcgplayer) && (priceDay < day || priceDay > today))
      values.push(`prices:${meta.id}`);
  }
  if ((lastBackup(paths, today) ?? '') < day) due.push('backup');
  // With catalogue and prices cards can already be searched and added while a new server fetches the big model.
  return [...catalogs, ...values, ...due, ...outdated];
};

/**
 * Starts the daily run and catches up on missed ones. Returns a function that stops it.
 * Every run only looks at what is missing, so it does not matter which of them were missed.
 */
export const startSchedule = (ctx: AppContext): (() => void) => {
  const startedAt = ctx.now().getTime();
  let handled = '';
  let recordedDay: Day | null = null;
  let prunedDay: Day | null = null;

  const attempt = (what: string, action: () => void) => {
    try {
      action();
    } catch (error) {
      log.error(what, error);
    }
  };

  const lastDay = ctx.db.prepare('SELECT coalesce(max(day), 0) FROM main.entry_day').pluck();
  const tick = () => {
    const now = ctx.now();
    const today = dayOf(now);
    // Right after a power cut the clock may still be behind, and days long recorded would be written anew.
    // It is right after a while, or as soon as somebody has set it, also when it was ahead.
    const isTrusted = Math.abs(now.getTime() - startedAt) >= AFTER_START[0]! * 60_000;
    if (!isTrusted && dayNumber(today) < (lastDay.get() as number)) return;
    if (today !== recordedDay) {
      recordedDay = today;
      // Price jobs write the day again with new prices. This row is for the day on which none of them succeeds.
      attempt('Der Tageswert der Sammlung ließ sich nicht speichern', () => snapshotDay(ctx, today));
    }
    const run = latestRun(now);
    const extra = AFTER_START.filter((minutes) => now.getTime() - startedAt >= minutes * 60_000).length;
    const key = `${run.day} ${run.time} ${extra}`;
    if (key === handled) return;
    const first = handled === '';
    handled = key;
    if (prunedDay !== run.day) {
      prunedDay = run.day;
      pruneImages(ctx.paths.images, IMAGE_CACHE_BYTES).catch((error) =>
        log.error('Der Bildspeicher ließ sich nicht aufräumen', error),
      );
    }
    attempt('Die Tagesaufgaben ließen sich nicht starten', () => {
      for (const id of dueJobs(ctx, run.day, first)) void ctx.jobs.run(id);
    });
  };

  tick();
  const timer = setInterval(tick, 60_000);
  return () => clearInterval(timer);
};
