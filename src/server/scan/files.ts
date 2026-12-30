import { randomBytes } from 'node:crypto';
import { closeSync, copyFileSync, fsyncSync, openSync, renameSync, rmSync } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { log } from '../log.ts';

// Until a card is confirmed, its photo is the only trace of it. Therefore nothing here counts as done before it would
// survive a power cut.

export const photoName = (id: string): string => `${id}.jpg`;
export const isPhoto = (name: string): boolean => /^[0-9a-f]{32}\.jpg$/.test(name);
/** A photo that is being written. */
export const isPart = (name: string): boolean => /^[0-9a-f]{32}\.jpg\.[0-9a-f]+\.part$/.test(name);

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

const partOf = (file: string): string => `${file}.${randomBytes(6).toString('hex')}.part`;

/** Writes a part next to `file` and returns its name. */
export const writePart = async (file: string, bytes: Buffer): Promise<string> => {
  const part = partOf(file);
  try {
    const handle = await open(part, 'wx');
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    // The phone tries again and again. On a full disk every attempt would take more of the last free space.
    dropFile(part);
    throw error;
  }
  return part;
};

export const finishPart = (part: string, file: string): void => {
  renameSync(part, file);
  syncFolder(path.dirname(file));
};

export const copyPhoto = (from: string, to: string): void => {
  const part = partOf(to);
  try {
    copyFileSync(from, part);
    const fd = openSync(part, 'r+');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    finishPart(part, to);
  } catch (error) {
    dropFile(part);
    throw error;
  }
};

/** Removes a file nobody needs any more. What cannot be removed now is left to tidy(). */
export const dropFile = (file: string): void => {
  try {
    rmSync(file, { force: true });
  } catch (error) {
    log.warn(`${path.basename(file)} ließ sich nicht löschen`, error);
  }
};
