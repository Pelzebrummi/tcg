import { existsSync, readdirSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { log } from '../log.ts';
import { copyPhoto, dropFile, isPart, isPhoto, photoName } from './files.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** So long a confirmation can still be repeated or undone. */
const CLOSED_DAYS = 7;

/** Read in one go. Asking for one photo after the other would take minutes with a long log of changes. */
const PHOTOS_OF_ENTRIES = `
  SELECT photo, user_id FROM main.entry
  UNION SELECT value ->> 'photo', user_id FROM main.change, json_each(rows_before)
  UNION SELECT value ->> 'photo', user_id FROM main.change, json_each(rows_after)`;

const photosIn = (dir: string): string[] => readdirSync(dir).filter(isPhoto);

/** The photos of an account. To be asked for before it is deleted, because its rows go with it. */
export const photosOf = (db: Db, userId: number): string[] => {
  const scans = db.prepare('SELECT id FROM main.scan WHERE user_id = ?').pluck().all(userId) as string[];
  const photos = db
    .prepare(`SELECT photo FROM (${PHOTOS_OF_ENTRIES}) WHERE user_id = ? AND photo IS NOT NULL`)
    .pluck()
    .all(userId) as string[];
  return [...scans.map(photoName), ...photos];
};

export const dropPhotos = ({ scans, photos, oldPhotos }: AppContext['paths'], names: readonly string[]): void => {
  for (const name of names) for (const dir of [scans, photos, oldPhotos]) dropFile(path.join(dir, name));
};

/**
 * Removes what confirmed scans and crashes leave behind.
 *
 * A photo stays with its entry for as long as undo can bring the entry back. Undo has no end: it restores the rows
 * stored in `change`, and those are never deleted.
 *
 * That nobody mentions a photo does not mean that nobody needs it. After a backup was restored, the database does not
 * know the photos taken since, and they may be the only trace of their cards. So they are put aside, and what the
 * database misses is taken back from there. Nothing there is ever deleted: there are only few, and no number of days
 * would be safe, because after a power cut the clock of a server may be years off.
 */
export const tidy = ({ db, paths, now }: Pick<AppContext, 'db' | 'paths' | 'now'>): void => {
  const { scans, photos, oldPhotos } = paths;
  const time = now().getTime();

  /** Removes what broken uploads have left. A fresh part may belong to an upload that is still running. */
  const dropParts = (dir: string) => {
    for (const name of readdirSync(dir).filter(isPart)) {
      const file = path.join(dir, name);
      if (time - statSync(file).mtimeMs > HOUR) dropFile(file);
    }
  };
  const putAside = (dir: string, needed: ReadonlySet<unknown>) => {
    for (const name of photosIn(dir))
      if (!needed.has(name)) renameSync(path.join(dir, name), path.join(oldPhotos, name));
  };

  try {
    dropParts(scans);
    dropParts(photos);
    const forget = db.prepare('DELETE FROM main.scan WHERE closed_at < ? RETURNING id').pluck();
    // Their photos have long been copied to the entries, or nobody wanted to keep them.
    for (const id of forget.all(new Date(time - CLOSED_DAYS * DAY).toISOString()) as string[])
      dropFile(path.join(scans, photoName(id)));

    const known = db.prepare('SELECT id FROM main.scan').pluck().all() as string[];
    putAside(scans, new Set(known.map(photoName)));
    const ofEntries = new Set(db.prepare(`SELECT photo FROM (${PHOTOS_OF_ENTRIES})`).pluck().all());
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
  } catch (error) {
    log.error('Alte Fotos ließen sich nicht aufräumen', error);
  }
};
