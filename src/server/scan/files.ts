import { randomBytes } from 'node:crypto';
import { closeSync, copyFileSync, fsyncSync, openSync, renameSync, rmSync } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import type { Db } from '../db/open.ts';
import { log } from '../log.ts';

// Until a card is confirmed, its photo is the only trace of it. Therefore nothing here counts as done before it would
// survive a power cut.

/** Files of the scan service: photos and, while they are being written, their parts. The id is the first group. */
export const OWN_FILE = /^([0-9a-f]{32})\.jpg(\.[0-9a-f]+\.part)?$/;
export const photoName = (id: string): string => `${id}.jpg`;

/** Writes a new name in a folder to the disk. Windows and some network file systems have no way to do that. */
const syncFolder = (dir: string): void => {
  try {
    const fd = openSync(dir, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {
    // The file system does it on its own a few seconds later.
  }
};

/** Writes a part next to `file` and returns its name. */
export const writePart = async (file: string, bytes: Buffer): Promise<string> => {
  const part = `${file}.${randomBytes(6).toString('hex')}.part`;
  const handle = await open(part, 'wx');
  try {
    await handle.writeFile(bytes);
    await handle.sync();
  } finally {
    await handle.close();
  }
  return part;
};

export const finishPart = (part: string, file: string): void => {
  renameSync(part, file);
  syncFolder(path.dirname(file));
};

export const copyPhoto = (from: string, to: string): void => {
  copyFileSync(from, to);
  const fd = openSync(to, 'r+');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  syncFolder(path.dirname(to));
};

/** Removes a file nobody needs any more. What cannot be removed now is left to tidy(). */
export const dropFile = (file: string): void => {
  try {
    rmSync(file, { force: true });
  } catch (error) {
    log.warn(`${path.basename(file)} ließ sich nicht löschen`, error);
  }
};

/** Runs a transaction that a power cut cannot take back. Otherwise it could undo the last seconds of app.db. */
export const durably = <T>(db: Db, transaction: () => T): T => {
  db.pragma('main.synchronous = FULL');
  try {
    return transaction();
  } finally {
    db.pragma('main.synchronous = NORMAL');
  }
};
