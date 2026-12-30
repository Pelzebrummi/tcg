import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { type Day, dayOf, formatDay } from '#shared/days.ts';
import type { Paths } from '../config.ts';
import type { AppContext } from '../context.ts';
import { APP_MIGRATIONS } from '../db/app-schema.ts';
import { backupTo } from '../db/open.ts';
import { JobError } from './errors.ts';

/** The names the app gives its copies. Everything else in the folder belongs to the owner. */
const DAILY = /^kartei-(\d{4}-\d{2}-\d{2})\.db$/;
const BEFORE_UPDATE = /^vor-update-(\d{4}-\d{2}-\d{2})T\d{2}-\d{2}-\d{2}-\d{3}Z\.db$/;

/** Newest first. */
const copiesOf = (dir: string, kind: RegExp): { name: string; day: Day }[] => {
  let names: string[] = [];
  try {
    names = readdirSync(dir).sort().reverse();
  } catch {
    // Without the folder there are none, and the next backup creates it.
  }
  return names.flatMap((name) => {
    const day = kind.exec(name)?.[1];
    return day ? { name, day } : [];
  });
};

/** Without days that are still to come, because those were written with a wrong clock. */
const copiesUntil = (today: Day, dir: string, kind: RegExp) => copiesOf(dir, kind).filter(({ day }) => day <= today);

/** Day of the newest daily backup. */
export const lastBackup = ({ backups }: Paths, today: Day): Day | null =>
  copiesUntil(today, backups, DAILY)[0]?.day ?? null;

/** Whether this version of the app can go on with a copy. */
const isUsable = (file: string): boolean => {
  try {
    const db = new BetterSqlite3(file, { readonly: true });
    try {
      const version = db.pragma('user_version', { simple: true }) as number;
      const isKnown = version > 0 && version <= APP_MIGRATIONS.length;
      return isKnown && db.pragma('quick_check', { simple: true }) === 'ok';
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
};

/** Name of the newest copy this version of the app can go on with, null when there is none. */
export const usableCopy = ({ backups }: Paths, today: Day): string | null => {
  const copies = [...copiesOf(backups, BEFORE_UPDATE), ...copiesOf(backups, DAILY)];
  // Days that are still to come go last: the clock was wrong when they were written, or it is wrong now.
  const isToCome = (day: Day) => Number(day > today);
  // By day, because weeks after an update last night's copy is the better one. Of the same day, the one from before the
  // update stays first: it holds what was added since the night.
  copies.sort((a, b) => isToCome(a.day) - isToCome(b.day) || b.day.localeCompare(a.day));
  return copies.find(({ name }) => isUsable(path.join(backups, name)))?.name ?? null;
};

/** Copies app.db. Older copies only go once the new one has been checked. `afterCopy` is for tests. */
export const runBackup = (
  { db, paths, now }: Pick<AppContext, 'db' | 'paths' | 'now'>,
  afterCopy: (file: string) => void = () => {},
): string => {
  const day = dayOf(now());
  backupTo(db, path.join(paths.backups, `kartei-${day}.db`), (copy) => {
    afterCopy(copy);
    if (!isUsable(copy)) {
      throw new JobError('Die neue Sicherung war beschädigt und wurde verworfen. Die älteren sind unverändert.');
    }
  });
  const old = [
    ...copiesUntil(day, paths.backups, DAILY).slice(14),
    ...copiesUntil(day, paths.backups, BEFORE_UPDATE).slice(5),
  ];
  for (const { name } of old) rmSync(path.join(paths.backups, name), { force: true });
  return `Sicherung vom ${formatDay(day)} erstellt.`;
};
