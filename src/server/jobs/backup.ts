import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { type Day, dayOf, formatDay } from '#shared/days.ts';
import type { Paths } from '../config.ts';
import type { AppContext } from '../context.ts';
import { backupTo } from '../db/open.ts';
import { JobError } from './errors.ts';

/** The names the app gives its copies. Everything else in the folder belongs to the owner. */
const DAILY = /^kartei-(\d{4}-\d{2}-\d{2})\.db$/;
const BEFORE_UPDATE = /^vor-update-(\d{4}-\d{2}-\d{2})T\d{2}-\d{2}-\d{2}-\d{3}Z\.db$/;

/** Newest first. A day that is still to come was written with a wrong clock and does not count. */
const copiesOf = (dir: string, kind: RegExp, today: Day): { name: string; day: Day }[] =>
  readdirSync(dir)
    .sort()
    .reverse()
    .flatMap((name) => {
      const day = kind.exec(name)?.[1];
      return day && day <= today ? { name, day } : [];
    });

/** Day of the newest daily backup. Without the folder there is none, and the next backup creates it. */
export const lastBackup = ({ backups }: Paths, today: Day): Day | null => {
  try {
    return copiesOf(backups, DAILY, today)[0]?.day ?? null;
  } catch {
    return null;
  }
};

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
  backupTo(db, path.join(paths.backups, `kartei-${day}.db`), (copy) => {
    afterCopy(copy);
    if (!isSound(copy)) {
      throw new JobError('Die neue Sicherung war beschädigt und wurde verworfen. Die älteren sind unverändert.');
    }
  });
  const old = [
    ...copiesOf(paths.backups, DAILY, day).slice(14),
    ...copiesOf(paths.backups, BEFORE_UPDATE, day).slice(5),
  ];
  for (const { name } of old) rmSync(path.join(paths.backups, name), { force: true });
  return `Sicherung vom ${formatDay(day)} erstellt.`;
};
