import { closeSync, existsSync, mkdirSync, openSync, readSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import BetterSqlite3, { type Database } from 'better-sqlite3';
import type { Paths } from '../config.ts';
import { FAULT_MESSAGES, faultOf } from '../faults.ts';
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
  // The switch to WAL is written with a journal. EXTRA makes sure that the journal is gone for good before there is a
  // -wal file. If a power cut brought it back, it would undo the switch, see dropForeignWal.
  db.pragma('synchronous = EXTRA');
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
};

/**
 * A backup copied over app.db must not meet the -wal file that a crash of the old one has left behind. SQLite would
 * put those pages into it. The byte at 18 tells them apart: it is 1 in every copy this app writes, and SQLite makes
 * it 2 before it creates a -wal file.
 */
const dropForeignWal = (file: string): void => {
  if (!existsSync(file) || !existsSync(`${file}-wal`)) return;
  const mode = Buffer.alloc(1);
  const fd = openSync(file, 'r');
  try {
    readSync(fd, mode, 0, 1, 18);
  } finally {
    closeSync(fd);
  }
  if (mode[0] !== 1) return;
  log.warn('app.db ist eine zurückgespielte Sicherung. Die Reste der vorigen Datenbank daneben werden gelöscht.');
  for (const suffix of ['-wal', '-shm']) rmSync(file + suffix, { force: true });
};

/** Consistent copy of an open database, also while others are writing. It gets its name once it is complete. */
export const backupTo = (db: Database, file: string, check: (copy: string) => void = () => {}): void => {
  const dir = path.dirname(file);
  // Always the same name: what a power cut leaves behind goes with the next copy.
  const temporary = path.join(dir, 'neu.db.tmp');
  const discard = () => {
    for (const suffix of ['', '-journal']) rmSync(temporary + suffix, { force: true });
  };
  mkdirSync(dir, { recursive: true });
  discard();
  try {
    db.prepare('VACUUM main INTO ?').run(temporary);
    check(temporary);
    renameSync(temporary, file);
  } catch (error) {
    // On a full disk half a copy would take the last free space.
    discard();
    throw error;
  }
};

/** Opens app.db and brings it to the current schema. A copy is written first, and a failure changes nothing. */
export const openAppDb = (p: Paths, migrations = APP_MIGRATIONS, now = new Date()): Database => {
  const existed = existsSync(p.appDb);
  const copy = path.join(p.backups, `vor-update-${now.toISOString().replace(/[:.]/g, '-')}.db`);
  let db: Database | undefined;
  let version: number;
  try {
    dropForeignWal(p.appDb);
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
      if (existed && version > 0) backupTo(db, copy);
      db.transaction(() => {
        for (const migrate of migrations.slice(version)) migrate(db);
        db.pragma(`user_version = ${migrations.length}`);
      })();
    }
    return db;
  } catch (error) {
    db.close();
    // The database is as it was, so nobody needs the copy. Every further attempt would leave another one.
    rmSync(copy, { force: true });
    if (error instanceof MigrationError) throw error;
    throw new MigrationError('failed', 'Die Datenbank konnte nicht auf den neuen Stand gebracht werden.', error);
  }
};

/** Opens catalog.db and brings it to the current schema. */
export const openCatalogDb = (file: string): Database => {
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

/**
 * What is wrong with catalog.db, null when nothing is. quick_check takes a quarter of the time, but it does not compare
 * the indexes with their tables. A wrong index lets every later import fail.
 */
const damageOf = (file: string): unknown => {
  try {
    const db = openCatalogDb(file);
    try {
      const answer = db.pragma('integrity_check(1)', { simple: true });
      return answer === 'ok' ? null : answer;
    } finally {
      db.close();
    }
  } catch (error) {
    if (faultOf(error) !== 'damaged') throw error;
    return error;
  }
};

/** Copies the history of prices into a new catalogue. Damage ends it, and what was read until then stays. */
const saveHistory = (file: string, next: string): void => {
  const target = openCatalogDb(next);
  try {
    const source = new BetterSqlite3(file, { readonly: true });
    try {
      const rows = source.prepare('SELECT source, product, sub, day, value FROM price_day').raw().iterate();
      const insert = target.prepare('INSERT INTO price_day (source, product, sub, day, value) VALUES (?, ?, ?, ?, ?)');
      target.exec('BEGIN');
      try {
        for (const row of rows) insert.run(row as unknown[]);
      } finally {
        target.exec('COMMIT');
      }
    } finally {
      source.close();
    }
  } finally {
    target.close();
  }
};

/** Starts a new catalog.db. Everything in it can be fetched again, except the history of prices. */
const replaceCatalog = (file: string): void => {
  const next = `${file}.tmp`;
  const drop = (name: string) => {
    for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(name + suffix, { force: true });
  };
  drop(next);
  try {
    saveHistory(file, next);
  } catch (error) {
    log.warn('Vom Preisverlauf der Karten ließ sich nicht alles retten', error);
    // On a full disk the new file is not complete either. Without the old one there is room again.
    if (faultOf(error) !== 'damaged') drop(next);
  }
  drop(file);
  if (existsSync(next)) renameSync(next, file);
  else openCatalogDb(file).close();
};

/**
 * The connection the server works with: app.db as `main`, catalog.db attached as `cat`.
 * Nothing in the server process writes to `cat`.
 */
export const openDatabases = (p: Paths): Database => {
  const db = openAppDb(p);
  try {
    // Damage in the search index may escape the check, but not the next import.
    const noticed = db
      .prepare(`SELECT message FROM job WHERE id LIKE 'catalog:%' AND state = 'failed' AND message = ?`)
      .pluck()
      .get(FAULT_MESSAGES.damaged);
    // It can only be replaced here: later the server has the file open and would go on reading the old one.
    const damage = noticed ?? damageOf(p.catalogDb);
    if (damage) {
      log.warn('Der Kartenkatalog ist beschädigt und wird neu aufgebaut', damage);
      replaceCatalog(p.catalogDb);
    }
    db.prepare('ATTACH ? AS cat').run(p.catalogDb);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
};
