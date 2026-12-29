import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { formatCount } from '#shared/counts.ts';
import { dayOf } from '#shared/days.ts';
import type { AppContext } from '../context.ts';
import { HttpError } from '../http.ts';
import { log } from '../log.ts';
import { type Net, SourceError } from '../net.ts';
import { appendExtra, type Fingerprint, knownImages } from './engine/gallery.ts';
import { dropFile } from './files.ts';
import type { Report } from './jobs.ts';
import { findNewPictures, type Picture } from './new-pictures.ts';
import { openUnreadable } from './unreadable.ts';

interface Options {
  /**
   * Pictures per run, usually one a day. When the gallery was published it lacked 553 pictures of Cyberpunk and 2423
   * of Pokémon, so the first day covers all of Cyberpunk and the sets of the last months.
   */
  perRun?: number;
  /** The sources are there for people who look at single cards. */
  pauseMs?: number;
}

/** So many are handed to the recognition at once, because it has to start anew to see them. */
const PORTION = 250;
/** So many failures in a row that are not due to the picture mean that the source or the recognition is down. */
const MOST_FAILURES = 3;

/** The picture does not exist, for which TCGplayer answers with 403, or it cannot be decoded. */
const isDueToPicture = (error: unknown): boolean =>
  error instanceof SourceError ? [403, 404, 410].includes(error.status ?? 0) : (error as HttpError).status === 400;

const fetchPicture = async (net: Net, url: string, signal: AbortSignal): Promise<Buffer> => {
  try {
    // The second signal also ends a download that stalls after it has begun.
    const limited = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
    const answer = await net.get(url, { signal: limited, timeoutMs: 15_000, attempts: 2 });
    return Buffer.from(await answer.arrayBuffer());
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof SourceError) throw error;
    throw new SourceError(`${new URL(url).host} hat ein Bild nicht vollständig geliefert.`, null, error);
  }
};

/** Computes fingerprints for pictures of the catalogue that the gallery lacks. Returns a German summary. */
export const readNewPictures = async (
  { db, games, net, now, paths, recogniser }: Omit<AppContext, 'jobs'>,
  report: Report,
  signal: AbortSignal,
  { perRun = 1000, pauseMs = 500 }: Options = {},
): Promise<string> => {
  if (recogniser.state().state === 'missing') return 'Die Kartenerkennung ist noch nicht geladen.';
  const unreadable = openUnreadable(paths.models, dayOf(now()));
  const missing = await findNewPictures(db, knownImages(paths.models));
  const due = missing.filter(({ image }) => unreadable.isDue(image));
  const wanted = due.slice(0, perRun);
  if (wanted.length === 0) return 'Alle Kartenbilder sind bekannt.';

  const file = path.join(paths.downloads, 'kartenbild');
  const stopped = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  stopped.catch(() => {});
  const read = async ({ image, game }: Picture): Promise<Fingerprint> => {
    const url = games.find(({ meta }) => meta.id === game)?.imageUrl(image, 480);
    if (!url) throw new SourceError('Für dieses Bild gibt es keine Adresse.', 404);
    await writeFile(file, await fetchPicture(net, url, signal));
    return { image, vector: await Promise.race([recogniser.fingerprint(file), stopped]) };
  };

  let portion: Fingerprint[] = [];
  let added = 0;
  const save = () => {
    unreadable.save();
    if (portion.length === 0) return;
    appendExtra(paths.models, portion);
    added += portion.length;
    portion = [];
    recogniser.reload().catch((error) => log.error('Die Kartenerkennung ließ sich nicht neu laden', error));
  };

  let failed = 0;
  let inARow = 0;
  try {
    for (const [i, picture] of wanted.entries()) {
      report(i / wanted.length, `${formatCount(i)} von ${formatCount(wanted.length)} Bildern eingelesen`);
      try {
        portion.push(await read(picture));
        unreadable.remove(picture.image);
        inARow = 0;
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof HttpError && error.code === 'recognition-unavailable') throw error;
        // Whatever the reason, the next run must not begin with the same pictures.
        unreadable.add(picture.image);
        failed++;
        if (!isDueToPicture(error) && ++inARow === MOST_FAILURES) throw error;
      }
      if (portion.length === PORTION) save();
      await sleep(pauseMs, undefined, { signal });
    }
  } finally {
    dropFile(file);
    save();
  }
  const rest = due.length - wanted.length;
  return `Neue Kartenbilder: ${[
    `${formatCount(added)} eingelesen`,
    ...(failed > 0 ? [`${formatCount(failed)} nicht lesbar`] : []),
    ...(rest > 0 ? [`${formatCount(rest)} für die nächsten Tage übrig`] : []),
  ].join(', ')}.`;
};
