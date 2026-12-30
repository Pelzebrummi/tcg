import { existsSync, readdirSync, renameSync, statSync, utimesSync } from 'node:fs';
import path from 'node:path';
import type { AppContext } from '../context.ts';
import { log } from '../log.ts';
import { copyPhoto, dropFile, isPart, isPhoto, photoName } from './files.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** So long a confirmation can still be repeated or undone. */
const CLOSED_DAYS = 7;
/** So long a photo nobody mentions is kept. docs/installation.md names the time and the folder. */
const OLD_DAYS = 30;

/** Read in one go. Asking for one photo after the other would take minutes with a long log of changes. */
const PHOTOS_OF_ENTRIES = `
  SELECT photo FROM main.entry
  UNION SELECT value ->> 'photo' FROM main.change, json_each(rows_before)
  UNION SELECT value ->> 'photo' FROM main.change, json_each(rows_after)`;

const photosIn = (dir: string): string[] => readdirSync(dir).filter(isPhoto);

/** Removes what broken uploads have left. A fresh part may belong to an upload that is still running. */
const dropParts = (dir: string): void => {
  for (const name of readdirSync(dir).filter(isPart)) {
    const file = path.join(dir, name);
    if (Date.now() - statSync(file).mtimeMs > HOUR) dropFile(file);
  }
};

/**
 * Removes what confirmed scans, crashes and deleted accounts leave behind.
 *
 * A photo stays with its entry for as long as undo can bring the entry back. Undo has no end: it restores the rows
 * stored in `change`, and those are never deleted.
 *
 * That nobody mentions a photo does not mean that nobody needs it. After a backup was restored, the database does not
 * know the photos taken since, and they may be the only trace of their cards. So they are put aside for a while, and
 * what the database misses is taken back from there. Only what has just lost its account has to go `atOnce`.
 *
 * After a power cut the clock of a server may be years off until the network has told it the time. That must not cost
 * a photo either.
 */
export const tidy = ({ db, paths, now }: Pick<AppContext, 'db' | 'paths' | 'now'>, atOnce = false): void => {
  const { scans, photos, oldPhotos } = paths;
  const time = now();
  const daysAgo = (days: number) => new Date(time.getTime() - days * DAY);

  const justFound = new Set<string>();
  const putAside = (dir: string, needed: ReadonlySet<unknown>) => {
    for (const name of photosIn(dir)) {
      if (needed.has(name)) continue;
      const file = path.join(dir, name);
      // The days count from now, however old the photo is. Only a clock that is behind makes it newer than now.
      const found = new Date(Math.max(time.getTime(), statSync(file).mtimeMs));
      utimesSync(file, found, found);
      renameSync(file, path.join(oldPhotos, name));
      justFound.add(name);
    }
  };

  try {
    dropParts(scans);
    dropParts(photos);
    const forget = db.prepare('DELETE FROM main.scan WHERE closed_at < ? RETURNING id').pluck();
    // Their photos have long been copied to the entries, or nobody wanted to keep them.
    for (const id of forget.all(daysAgo(CLOSED_DAYS).toISOString()) as string[])
      dropFile(path.join(scans, photoName(id)));

    const known = db.prepare('SELECT id FROM main.scan').pluck().all() as string[];
    putAside(scans, new Set(known.map(photoName)));
    const ofEntries = new Set(db.prepare(PHOTOS_OF_ENTRIES).pluck().all());
    putAside(photos, ofEntries);

    for (const name of photosIn(oldPhotos)) {
      if (ofEntries.has(name) && !existsSync(path.join(photos, name)))
        renameSync(path.join(oldPhotos, name), path.join(photos, name));
    }
    // What was waiting at the time of the backup may have been confirmed since. A copy, because the entry needs its
    // photo again when the other database comes back.
    const open = db.prepare('SELECT id FROM main.scan WHERE closed_at IS NULL').pluck().all() as string[];
    for (const name of open.map(photoName)) {
      if (existsSync(path.join(scans, name))) continue;
      const source = [photos, oldPhotos].map((dir) => path.join(dir, name)).find((file) => existsSync(file));
      if (source) copyPhoto(source, path.join(scans, name));
    }

    // When the last job seems to be that long ago as well, the next day's run decides. By then the jobs have worked
    // again, or the clock is right.
    const worked = db.prepare('SELECT max(finished_at) FROM main.job').pluck().get() as string | null;
    const isOff = (worked ?? '') < daysAgo(OLD_DAYS).toISOString();
    for (const name of photosIn(oldPhotos)) {
      const file = path.join(oldPhotos, name);
      const isOver = atOnce ? justFound.has(name) : !isOff && statSync(file).mtimeMs < daysAgo(OLD_DAYS).getTime();
      if (isOver) dropFile(file);
    }
  } catch (error) {
    log.error('Alte Fotos ließen sich nicht aufräumen', error);
  }
};
