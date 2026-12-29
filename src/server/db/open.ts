import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import BetterSqlite3, { type Database } from 'better-sqlite3';
import type { Paths } from '../config.ts';
import { log } from '../log.ts';
import { APP_MIGRATIONS } from './app-schema.ts';
import { prepareCatalog } from './catalog-schema.ts';

export type Db = Database;

/** The collection could not be opened safely. The server then shows a maintenance page instead of crashing. */
export class MigrationError extends Error {
  readonly reason: 'newer' | 'failed' | 'unreadable';
  constructor(reason: 'newer' | 'failed' | 'unreadable', message: string, cause?: unknown) {
    super(message, { cause });
    this.reason = reason;
  }
}

const configure = (db: Database): void => {
  db.pragma('busy_timeout = 30000');
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
};

/** Consistent copy of an open database, also while others are writing. */
export const backupTo = (db: Database, file: string): void => {
  const temporary = `${file}.part`;
  rmSync(temporary, { force: true });
  db.prepare('VACUUM main INTO ?').run(temporary);
  renameSync(temporary, file);
};

/** Keeps the newest files of a kind. */
export const pruneBackups = (dir: string, prefix: string, keep: number): void => {
  const files = readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.db'))
    .sort()
    .reverse();
  for (const name of files.slice(keep)) rmSync(path.join(dir, name), { force: true });
};

/** Opens app.db and brings it to the current schema. A copy is written first, and a failure changes nothing. */
export const openAppDb = (p: Paths, migrations = APP_MIGRATIONS, now = new Date()): Database => {
  const existed = existsSync(p.appDb);
  let db: Database | undefined;
  let version: number;
  try {
    db = new BetterSqlite3(p.appDb);
    configure(db);
    version = db.pragma('user_version', { simple: true }) as number;
  } catch (error) {
    db?.close();
    throw new MigrationError('unreadable', `Die Datenbank ${p.appDb} lässt sich nicht öffnen.`, error);
  }
  try {
    if (version > migrations.length) {
      throw new MigrationError(
        'newer',
        `Die Datenbank stammt von einer neueren Version der App (Stand ${version}, bekannt ist ${migrations.length}).`,
      );
    }
    if (version < migrations.length) {
      if (existed && version > 0) {
        const stamp = now.toISOString().replace(/[:.]/g, '-');
        backupTo(db, path.join(p.backups, `vor-update-${stamp}.db`));
        pruneBackups(p.backups, 'vor-update-', 5);
      }
      db.transaction(() => {
        for (const migrate of migrations.slice(version)) migrate(db);
        db.pragma(`user_version = ${migrations.length}`);
      })();
    }
    return db;
  } catch (error) {
    db.close();
    if (error instanceof MigrationError) throw error;
    throw new MigrationError('failed', 'Die Datenbank konnte nicht auf den neuen Stand gebracht werden.', error);
  }
};

/** Opens catalog.db. It holds nothing that cannot be fetched again, so a damaged file is simply replaced. */
export const openCatalogDb = (file: string): Database => {
  const open = () => {
    const db = new BetterSqlite3(file);
    try {
      configure(db);
      prepareCatalog(db);
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  };
  try {
    return open();
  } catch (error) {
    const code = (error as { code?: string }).code ?? '';
    if (!/^SQLITE_(CORRUPT|NOTADB)/.test(code)) throw error;
    log.warn('Der Kartenkatalog war beschädigt und wird neu aufgebaut', error);
    for (const suffix of ['', '-wal', '-shm']) rmSync(file + suffix, { force: true });
    return open();
  }
};

/**
 * The connection the server works with: app.db as `main`, catalog.db attached as `cat`.
 * Nothing in the server process writes to `cat`.
 */
export const openDatabases = (p: Paths): Database => {
  const db = openAppDb(p);
  openCatalogDb(p.catalogDb).close();
  db.prepare('ATTACH ? AS cat').run(p.catalogDb);
  return db;
};
