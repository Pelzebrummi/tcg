import path from 'node:path';
import type { AppContext } from '../context.ts';
import { HttpError } from '../http.ts';
import { readCatalogInfo } from '../jobs/info.ts';
import { log } from '../log.ts';
import { getSettings } from '../settings/service.ts';
import { photoName } from './files.ts';
import { type ScanRow, toStored } from './info.ts';

const LOOK_AGAIN_MS = 2000;
/** The pause after a result could not be written, for example because the disk is full. */
const TRY_AGAIN_MS = 30_000;

/** What has to arrive before a photo can be recognised, in German for the person who waits. Null when all is there. */
export const obstacle = ({ db, games, jobs, recogniser }: AppContext): string | null => {
  const busy = new Set(
    jobs.states().flatMap(({ id, state }) => (state === 'waiting' || state === 'running' ? id : [])),
  );
  if (recogniser.state().state === 'missing')
    return busy.has('assets')
      ? 'Die Kartenerkennung wird noch geladen. Danach geht es von selbst weiter.'
      : 'Die Kartenerkennung ließ sich noch nicht laden. Kartei versucht es später noch einmal und macht dann von selbst weiter.';
  const loading = games.find(({ meta }) => busy.has(`catalog:${meta.id}`) && !readCatalogInfo(db, meta.id));
  if (loading) return `Der Katalog ${loading.meta.name} wird noch geladen. Danach geht es von selbst weiter.`;
  return db.prepare('SELECT 1 FROM cat.print LIMIT 1').get()
    ? null
    : 'Der Kartenkatalog ließ sich noch nicht laden. Kartei versucht es später noch einmal und macht dann von selbst weiter.';
};

export interface Queue {
  /** Id of the photo that is being recognised. */
  current(): string | null;
  /** Looks for waiting photos. */
  wake(): void;
  /** Does not wait for the photo in work. It stays in the table as waiting, and the next start continues with it. */
  stop(): void;
}

/** Recognises the waiting photos in the background, one after the other, oldest first. */
export const createQueue = (ctx: AppContext, onEnd: (id: string) => void): Queue => {
  const { db, paths, recogniser } = ctx;
  let current: string | null = null;
  let working = false;
  let stopped = false;
  let later: NodeJS.Timeout | undefined;

  const next = (): Pick<ScanRow, 'id' | 'user_id'> | undefined =>
    db
      .prepare(
        `SELECT id, user_id FROM main.scan WHERE state = 'waiting' AND closed_at IS NULL
         ORDER BY created_at, id LIMIT 1`,
      )
      .get() as Pick<ScanRow, 'id' | 'user_id'> | undefined;

  const recognise = async ({ id, user_id }: Pick<ScanRow, 'id' | 'user_id'>) => {
    const { preferredLang } = getSettings(db, user_id);
    try {
      const result = await recogniser.recognise(path.join(paths.scans, photoName(id)), preferredLang);
      return { state: 'done', message: null, result: toStored(result) };
    } catch (error) {
      // Known errors have been logged where they happened.
      if (error instanceof HttpError) return { state: 'failed', message: error.message, result: null };
      if (!stopped) log.error('Ein Foto ließ sich nicht erkennen', error);
      return { state: 'failed', message: 'Die Karte konnte nicht erkannt werden.', result: null };
    }
  };

  const work = async (): Promise<void> => {
    try {
      for (let scan = next(); scan; scan = next()) {
        if (obstacle(ctx)) {
          later = setTimeout(wake, LOOK_AGAIN_MS).unref();
          return;
        }
        current = scan.id;
        const outcome = await recognise(scan);
        // The database may be closed by now.
        if (stopped) return;
        // The models can disappear after they were looked for.
        if (outcome.state === 'done' || recogniser.state().state !== 'missing') {
          db.prepare(
            'UPDATE main.scan SET state = :state, message = :message, result = :result WHERE id = :id AND closed_at IS NULL',
          ).run({ ...outcome, id: scan.id });
        }
        current = null;
        onEnd(scan.id);
      }
    } finally {
      // In the same step as the last look into the table, so that no photo can come in between.
      current = null;
      working = false;
    }
  };

  const wake = (): void => {
    if (working || stopped) return;
    working = true;
    clearTimeout(later);
    work().catch((error) => {
      log.error('Die Kartenerkennung wurde unterbrochen', error);
      later = setTimeout(wake, TRY_AGAIN_MS).unref();
    });
  };

  return {
    current: () => current,
    wake,
    stop: () => {
      stopped = true;
      clearTimeout(later);
    },
  };
};
