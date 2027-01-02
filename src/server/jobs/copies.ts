import { existsSync, mkdirSync, readFileSync, renameSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { type Day, dayOf } from '#shared/days.ts';
import { SourceError } from '../net.ts';
import { readText } from './read-text.ts';
import type { Work } from './work.ts';

/** Folder of the copies below the download folder of a game. */
export const COPIES = 'tcgcsv';
const UPDATED_URL = 'https://tcgcsv.com/last-updated.txt';
const DAY_MS = 86_400_000;
/** The daily run starts at the same minute every day. This much is waited for instead of skipping a day. */
const PATIENCE_MS = 4 * 60_000;
/** The source has something new every day. A copy that seems to be so much newer has a wrong time. */
const TOO_NEW_MS = 2 * DAY_MS;
/** The source takes over changes once a day, and nobody knows in which time zone it tells their time. */
const TAKEN_OVER_MS = 2 * DAY_MS;

export interface Copies {
  /**
   * The file, from disk if it was fetched less than 24 hours ago or the source has nothing newer. `changed` is when this
   * file last changed, if the source says so.
   */
  read(url: string, changed?: Date | null): Promise<{ text: string; day: Day }>;
  /** What is on disk, however old it is. When nobody can say how old, it is as old as can be. */
  stored(url: string): { text: string; at: Date } | null;
}

/** Whether an address has to go through the copies. */
export const needsCopy = (url: string): boolean => new URL(url).host === 'tcgcsv.com' && url !== UPDATED_URL;

/**
 * tcgcsv.com allows one sync per file in 24 hours. Every access to it goes through these copies, so restarts, retries
 * and jobs that need the same file keep to that by themselves. The time of the file on disk is the time of the sync.
 */
export const createCopies = ({ dir, net, now, signal }: Pick<Work, 'dir' | 'net' | 'now' | 'signal'>): Copies => {
  const folder = path.join(dir, COPIES);
  const fileOf = (url: string) => path.join(folder, new URL(url).pathname.slice(1).replaceAll('/', '_'));
  let updated: Promise<number> | undefined;
  const lastUpdated = () => {
    updated ??= readText(net, UPDATED_URL, signal).then(({ text }) => {
      const time = Date.parse(text?.trim() ?? '');
      if (Number.isNaN(time)) throw new SourceError('tcgcsv.com nennt keinen Stand seiner Daten.');
      return time;
    });
    return updated;
  };

  const usable = async (file: string, changed: Date | null): Promise<boolean> => {
    if (!existsSync(file)) return false;
    const at = statSync(file).mtimeMs;
    if (changed && at >= changed.getTime() + TAKEN_OVER_MS && at <= now().getTime()) return true;
    const missing = at + DAY_MS - now().getTime();
    if (missing > PATIENCE_MS && missing <= DAY_MS) return true;
    const updated = await lastUpdated();
    // From a night on which the clock was ahead. When it is behind now instead, the two times still fit together.
    if (missing > DAY_MS && at > updated + TOO_NEW_MS) return false;
    if (updated <= at) return true;
    if (missing > 0 && missing <= PATIENCE_MS) await sleep(missing, undefined, { signal });
    return false;
  };

  return {
    read: async (url, changed = null) => {
      const file = fileOf(url);
      if (!(await usable(file, changed))) {
        const { text } = await readText(net, url, signal);
        try {
          JSON.parse(text ?? '');
        } catch (error) {
          throw new SourceError('Die Antwort von tcgcsv.com ist unvollständig.', null, error);
        }
        mkdirSync(folder, { recursive: true });
        writeFileSync(`${file}.neu`, text ?? '');
        utimesSync(`${file}.neu`, now(), now());
        renameSync(`${file}.neu`, file);
      }
      return { text: readFileSync(file, 'utf8'), day: dayOf(statSync(file).mtime) };
    },
    stored: (url) => {
      const file = fileOf(url);
      if (!existsSync(file)) return null;
      const { mtime } = statSync(file);
      return { text: readFileSync(file, 'utf8'), at: mtime > now() ? new Date(0) : mtime };
    },
  };
};
