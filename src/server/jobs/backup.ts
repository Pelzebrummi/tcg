import { readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { type Day, dayOf, formatDay } from '#shared/days.ts';
import type { Paths } from '../config.ts';
import type { AppContext } from '../context.ts';
import { backupTo, pruneBackups } from '../db/open.ts';
import { JobError } from './errors.ts';

const PREFIX = 'kartei-';
const KEEP = 14;

/** Day of the newest daily backup. */
export const lastBackup = ({ backups }: Paths): Day | null =>
  readdirSync(backups)
    .flatMap((name) => /^kartei-(\d{4}-\d{2}-\d{2})\.db$/.exec(name)?.[1] ?? [])
    .sort()
    .at(-1) ?? null;

const isSound = (file: string): boolean => {
  try {
    const db = new BetterSqlite3(file, { readonly: true });
    try {
      return db.pragma('quick_check', { simple: true }) === 'ok';
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
};

/** Copies app.db. Older copies only go once the new one has been checked. `afterCopy` is for tests. */
export const runBackup = (
  { db, paths, now }: Pick<AppContext, 'db' | 'paths' | 'now'>,
  afterCopy: (file: string) => void = () => {},
): string => {
  const day = dayOf(now());
  const fresh = path.join(paths.backups, 'neu.db.tmp');
  backupTo(db, fresh);
  afterCopy(fresh);
  if (!isSound(fresh)) {
    rmSync(fresh, { force: true });
    throw new JobError('Die neue Sicherung war beschädigt und wurde verworfen. Die älteren sind unverändert.');
  }
  renameSync(fresh, path.join(paths.backups, `${PREFIX}${day}.db`));
  pruneBackups(paths.backups, PREFIX, KEEP);
  return `Sicherung vom ${formatDay(day)} erstellt.`;
};
