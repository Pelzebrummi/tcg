import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createFolders, type Paths, paths } from '../config.ts';
import { pokemonSample } from '../testing.ts';
import { APP_MIGRATIONS } from './app-schema.ts';
import { ImportRefused, importCatalog, priceKey, readPriceRefs } from './catalog-writer.ts';
import { type MigrationError, openAppDb, openCatalogDb } from './open.ts';

let dir: string;
let p: Paths;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-db-'));
  p = paths(dir);
  createFolders(p);
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

const failure = (action: () => unknown): MigrationError => {
  try {
    action();
  } catch (error) {
    return error as MigrationError;
  }
  throw new Error('expected a failure');
};
const addUser = (file: string) => {
  const db = new BetterSqlite3(file);
  db.prepare(`INSERT INTO user (name, password, created_at) VALUES ('Anna', 'x', '2026-12-29')`).run();
  db.close();
};

describe('app.db', () => {
  test('gets the current schema and stays as it is on the next start', () => {
    openAppDb(p).close();
    addUser(p.appDb);
    const db = openAppDb(p);
    expect(db.pragma('user_version', { simple: true })).toBe(APP_MIGRATIONS.length);
    expect(db.prepare('SELECT count(*) FROM user').pluck().get()).toBe(1);
    db.close();
    expect(readdirSync(p.backups)).toEqual([]);
  });

  test('is copied before a migration and unchanged when the migration fails', () => {
    openAppDb(p).close();
    addUser(p.appDb);
    const broken = [
      ...APP_MIGRATIONS,
      (db: BetterSqlite3.Database) => {
        db.exec('DELETE FROM user; CREATE TABLE extra (id INTEGER)');
        throw new Error('broken on purpose');
      },
    ];
    expect(failure(() => openAppDb(p, broken)).reason).toBe('failed');
    const db = openAppDb(p);
    expect(db.pragma('user_version', { simple: true })).toBe(APP_MIGRATIONS.length);
    expect(db.prepare('SELECT count(*) FROM user').pluck().get()).toBe(1);
    expect(db.prepare(`SELECT count(*) FROM sqlite_schema WHERE name = 'extra'`).pluck().get()).toBe(0);
    db.close();
    const [backup] = readdirSync(p.backups);
    const copy = new BetterSqlite3(path.join(p.backups, backup!), { readonly: true });
    expect(copy.prepare('SELECT count(*) FROM user').pluck().get()).toBe(1);
    copy.close();
  });

  test('of a newer app version is refused and not touched', () => {
    openAppDb(p).close();
    const db = new BetterSqlite3(p.appDb);
    db.pragma('user_version = 999');
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.close();
    const before = readFileSync(p.appDb);
    expect(failure(() => openAppDb(p)).reason).toBe('newer');
    expect(readFileSync(p.appDb).equals(before)).toBe(true);
  });

  test('that is damaged is reported and not replaced', () => {
    writeFileSync(p.appDb, 'this is not a database, but it is somebody’s file '.repeat(100));
    const before = readFileSync(p.appDb);
    expect(failure(() => openAppDb(p)).reason).toBe('unreadable');
    expect(readFileSync(p.appDb).equals(before)).toBe(true);
  });
});

describe('catalog.db', () => {
  test('that is damaged is rebuilt', () => {
    writeFileSync(p.catalogDb, 'garbage '.repeat(1000));
    const db = openCatalogDb(p.catalogDb);
    expect(db.prepare('SELECT count(*) FROM print').pluck().get()).toBe(0);
    db.close();
  });

  test('takes a catalogue and gives the price references back', async () => {
    const db = openCatalogDb(p.catalogDb);
    const stats = await importCatalog(db, 'pokemon', 1, pokemonSample);
    expect(stats).toEqual({ sets: 3, prints: 6, variants: 7, priced: 6 });
    const refs = readPriceRefs(db, 'pokemon');
    expect(refs.get(priceKey('pokemon/german/perfect-order/001', 'reverse-holo'))).toEqual({
      cardmarket: { product: 1001, alt: true },
    });
    expect(refs.get(priceKey('pokemon/korean/nullifying-zero/012', 'holo'))).toEqual({
      cardmarket: { product: 2012, alt: false },
      estimate: true,
    });
    // A second import replaces the first one completely.
    expect(await importCatalog(db, 'pokemon', 1, pokemonSample)).toEqual(stats);
    expect(db.prepare('SELECT count(*) FROM print').pluck().get()).toBe(6);
    expect(db.prepare(`SELECT count(*) FROM search WHERE names MATCH '"silvarro"'`).pluck().get()).toBe(3);
    db.close();
  });

  test('keeps the old catalogue when an import breaks off, and readers never see half of it', async () => {
    const db = openCatalogDb(p.catalogDb);
    await importCatalog(db, 'pokemon', 1, pokemonSample);
    const reader = openCatalogDb(p.catalogDb);
    const count = () => reader.prepare('SELECT count(*) FROM print').pluck().get();
    await expect(
      importCatalog(db, 'pokemon', 1, async (out) => {
        out.set({ key: 'pokemon/x', lang: 'de', name: 'X' });
        expect(count()).toBe(6);
        throw new Error('connection lost');
      }),
    ).rejects.toThrow('connection lost');
    expect(count()).toBe(6);
    reader.close();
    db.close();
  });

  test('refuses a catalogue that is suspiciously small', async () => {
    const db = openCatalogDb(p.catalogDb);
    await expect(importCatalog(db, 'pokemon', 100, pokemonSample)).rejects.toThrow(ImportRefused);
    await importCatalog(db, 'pokemon', 1, pokemonSample);
    const single = importCatalog(db, 'pokemon', 1, async (out) => {
      out.set({ key: 'pokemon/x', lang: 'de', name: 'X' });
      out.print({
        key: 'pokemon/x/1',
        setKey: 'pokemon/x',
        langs: ['de'],
        name: 'X',
        variants: [{ key: 'a', label: 'A' }],
      });
    });
    await expect(single).rejects.toThrow(ImportRefused);
    expect(db.prepare('SELECT count(*) FROM print').pluck().get()).toBe(6);
    db.close();
  });

  test('refuses keys of another game', async () => {
    const db = openCatalogDb(p.catalogDb);
    await expect(importCatalog(db, 'cyberpunk', 1, pokemonSample)).rejects.toThrow('does not start with cyberpunk/');
    db.close();
  });

  test('survives a process that dies in the middle of an import', async () => {
    const db = openCatalogDb(p.catalogDb);
    await importCatalog(db, 'pokemon', 1, pokemonSample);
    db.exec('BEGIN IMMEDIATE');
    db.prepare('DELETE FROM print').run();
    // What is on disk now is what the next start finds after a kill.
    const copy = path.join(dir, 'after-kill.db');
    copyFileSync(p.catalogDb, copy);
    for (const suffix of ['-wal']) copyFileSync(p.catalogDb + suffix, copy + suffix);
    const next = openCatalogDb(copy);
    expect(next.prepare('SELECT count(*) FROM print').pluck().get()).toBe(6);
    next.close();
    db.exec('ROLLBACK');
    db.close();
  });
});
