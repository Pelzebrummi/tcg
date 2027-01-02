import {
  closeSync,
  copyFileSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { CatalogWriter, VariantInput } from '#games/types.ts';
import { createFolders, type Paths, paths } from '../config.ts';
import { FAULT_MESSAGES } from '../faults.ts';
import { readCatalogInfo, writeCatalogInfo } from '../jobs/info.ts';
import { pokemonProducts, pokemonSample } from '../testing.ts';
import { APP_MIGRATIONS } from './app-schema.ts';
import { countPrints, ImportRefused, importCatalog, priceKey, readPriceRefs } from './catalog-writer.ts';
import { backupTo, type MigrationError, openAppDb, openCatalogDb, openDatabases } from './open.ts';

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

const overwritePage = (file: string, page: number) => {
  const db = new BetterSqlite3(file, { readonly: true });
  const size = db.pragma('page_size', { simple: true }) as number;
  db.close();
  const fd = openSync(file, 'r+');
  writeSync(fd, Buffer.alloc(size, 'x'), 0, size, (page - 1) * size);
  closeSync(fd);
};
const oneCard =
  (image: string | null = null, variant: Partial<VariantInput> = {}) =>
  async (out: CatalogWriter) => {
    const setKey = 'pokemon/x';
    out.set({ key: setKey, lang: 'de', name: 'X' });
    out.print({
      ...{ key: `${setKey}/1`, setKey, langs: ['de'], name: 'X', image },
      variants: [{ key: 'a', label: 'A', ...variant }],
    });
  };

const withProducts = async (out: CatalogWriter) => {
  await pokemonSample(out);
  await pokemonProducts(out);
};

/** Overwrites the first page of a table. */
const damagePage = (file: string, table: string) => {
  const db = new BetterSqlite3(file, { readonly: true });
  const page = db.prepare('SELECT rootpage FROM sqlite_schema WHERE name = ?').pluck().get(table) as number;
  db.close();
  overwritePage(file, page);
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

  test('is copied before a migration', () => {
    openAppDb(p).close();
    addUser(p.appDb);
    const now = new Date('2026-12-29T02:30:00Z');
    openAppDb(p, [...APP_MIGRATIONS, (db) => db.exec('DELETE FROM user')], now).close();
    expect(readdirSync(p.backups)).toEqual(['vor-update-2026-12-29T02-30-00-000Z.db']);
    const copy = new BetterSqlite3(path.join(p.backups, 'vor-update-2026-12-29T02-30-00-000Z.db'), { readonly: true });
    expect(copy.pragma('user_version', { simple: true })).toBe(APP_MIGRATIONS.length);
    expect(copy.prepare('SELECT count(*) FROM user').pluck().get()).toBe(1);
    copy.close();
  });

  test('learns from what is recorded what was up to the owner', () => {
    const old = openAppDb(p, APP_MIGRATIONS.slice(0, 3));
    addUser(p.appDb);
    const put = old.prepare(
      `INSERT INTO entry (user_id, game, print_key, variant_key, lang, condition, quantity, facts, added_at, updated_at)
       VALUES (1, 'pokemon', 'x', 'holo', 'de', 'EX', 1, ?, '', '')`,
    );
    const keys = ['pokemon/x/1|holo|80|cardmarket|1012|', 'pokemon/x/1|holo|100', 'own'];
    for (const key of keys) put.run(JSON.stringify({ name: 'X', basis: { key, since: 20800 } }));
    put.run(JSON.stringify({ name: 'X', basis: null }));
    old.close();
    const db = openAppDb(p);
    const facts = db.prepare('SELECT facts FROM entry ORDER BY id').pluck().all() as string[];
    expect(facts.map((text) => JSON.parse(text).piece)).toEqual([
      { key: 'pokemon/x/1|holo|80', since: 20800 },
      { key: 'pokemon/x/1|holo|100', since: 20800 },
      { key: 'own', since: 20800 },
      undefined,
    ]);
    db.close();
  });

  test('is unchanged when a migration fails, and the attempt leaves no copy behind', () => {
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
    expect(readdirSync(p.backups)).toEqual([]);
    const db = openAppDb(p);
    expect(db.pragma('user_version', { simple: true })).toBe(APP_MIGRATIONS.length);
    expect(db.prepare('SELECT count(*) FROM user').pluck().get()).toBe(1);
    expect(db.prepare(`SELECT count(*) FROM sqlite_schema WHERE name = 'extra'`).pluck().get()).toBe(0);
    db.close();
  });

  test('a copy that breaks off leaves nothing behind', () => {
    openAppDb(p).close();
    addUser(p.appDb);
    damagePage(p.appDb, 'user');
    const db = new BetterSqlite3(p.appDb);
    expect(() => backupTo(db, path.join(p.backups, 'kartei-2026-12-28.db'))).toThrow('malformed');
    db.close();
    expect(readdirSync(p.backups)).toEqual([]);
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

  describe('after the process was killed', () => {
    const add = (db: BetterSqlite3.Database, name: string) =>
      db.prepare(`INSERT INTO user (name, password, created_at) VALUES (?, 'x', '2026-12-29')`).run(name);
    /** Closes a database, but leaves the files as they were before: that is what a killed process leaves behind. */
    const kill = (db: BetterSqlite3.Database) => {
      const files = [p.appDb, `${p.appDb}-wal`].map((file) => [file, readFileSync(file)] as const);
      db.close();
      for (const [file, content] of files) writeFileSync(file, content);
    };
    const names = () => {
      const db = openAppDb(p);
      const found = db.prepare('SELECT name FROM user ORDER BY id').pluck().all();
      expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
      db.close();
      return found;
    };

    test('a backup copied over it does not get the last changes of the old one', () => {
      const db = openAppDb(p);
      add(db, 'Anna');
      const backup = path.join(p.backups, 'kartei-2026-12-28.db');
      backupTo(db, backup);
      for (let i = 0; i < 50; i++) add(db, `Accident ${i}`);
      kill(db);
      copyFileSync(backup, p.appDb);
      expect(names()).toEqual(['Anna']);
    });

    test('its own last changes are still there, also right after a backup was restored', () => {
      const first = openAppDb(p);
      add(first, 'Anna');
      kill(first);
      expect(names()).toEqual(['Anna']);
      const db = openAppDb(p);
      const backup = path.join(p.backups, 'kartei-2026-12-28.db');
      backupTo(db, backup);
      db.close();
      copyFileSync(backup, p.appDb);
      const restored = openAppDb(p);
      add(restored, 'Ben');
      kill(restored);
      expect(names()).toEqual(['Anna', 'Ben']);
    });
  });

  test('that is damaged is reported and not replaced', () => {
    writeFileSync(p.appDb, 'this is not a database, but it is somebody’s file '.repeat(100));
    const before = readFileSync(p.appDb);
    expect(failure(() => openAppDb(p)).reason).toBe('unreadable');
    expect(readFileSync(p.appDb).equals(before)).toBe(true);
  });
});

describe('catalog.db', () => {
  test.each<[string, (file: string) => void]>([
    ['the whole file', (file) => writeFileSync(file, 'garbage '.repeat(1000))],
    ['one page', (file) => damagePage(file, 'print')],
    [
      'an index that no longer fits its table',
      (file) => {
        const db = new BetterSqlite3(file).unsafeMode();
        db.pragma('writable_schema = ON');
        db.exec(`UPDATE sqlite_schema SET sql = replace(sql, '(image)', '(artist)') WHERE name = 'print_image'`);
        db.close();
      },
    ],
  ])('is replaced at the start when it is damaged, app.db never: %s', async (_, damage) => {
    openAppDb(p).close();
    addUser(p.appDb);
    const cat = openCatalogDb(p.catalogDb);
    await importCatalog(cat, 'pokemon', 1, pokemonSample);
    cat.close();
    damage(p.catalogDb);
    openDatabases(p).close();
    const next = openCatalogDb(p.catalogDb);
    expect(await importCatalog(next, 'pokemon', 1, pokemonSample)).toMatchObject({ prints: 6 });
    next.close();
    const db = openDatabases(p);
    expect(db.prepare('SELECT count(*) FROM cat.print').pluck().get()).toBe(6);
    expect(db.prepare('SELECT count(*) FROM main.user').pluck().get()).toBe(1);
    db.close();
  });

  describe('the history of prices, which nobody can fetch again, moves to the new file', () => {
    const DAYS = 5000;
    const history = () => {
      const db = openDatabases(p);
      const days = db.prepare('SELECT day FROM cat.price_day ORDER BY day').pluck().all();
      db.close();
      return days;
    };
    beforeEach(() => {
      openAppDb(p).close();
      const cat = openCatalogDb(p.catalogDb);
      const insert = cat.prepare(`INSERT INTO price_day VALUES ('cardmarket', 1, '', ?, 450)`);
      cat.transaction(() => Array.from({ length: DAYS }, (_, day) => insert.run(day)))();
      cat.close();
    });

    test('completely, when something else is damaged', () => {
      damagePage(p.catalogDb, 'print');
      expect(history()).toHaveLength(DAYS);
      expect(readdirSync(dir).filter((name) => name.startsWith('catalog'))).toEqual(['catalog.db']);
    });

    test('up to the damaged place', () => {
      const db = new BetterSqlite3(p.catalogDb, { readonly: true });
      const last = `SELECT pageno FROM dbstat WHERE name = 'price_day' AND pagetype = 'leaf' ORDER BY path DESC LIMIT 1`;
      const page = db.prepare(last).pluck().get() as number;
      db.close();
      overwritePage(p.catalogDb, page);
      const days = history();
      expect(days.length).toBeGreaterThan(DAYS / 2);
      expect(days.length).toBeLessThan(DAYS);
    });

    test('unless nothing can be read', () => {
      writeFileSync(p.catalogDb, 'garbage '.repeat(1000));
      expect(history()).toEqual([]);
    });
  });

  test('is also replaced when the last import has run into damage that no check finds', async () => {
    const app = openAppDb(p);
    app
      .prepare(
        `INSERT INTO job (id, state, message, finished_at) VALUES ('catalog:pokemon', 'failed', ?, '2026-12-29')`,
      )
      .run(FAULT_MESSAGES.damaged);
    app.close();
    const cat = openCatalogDb(p.catalogDb);
    await importCatalog(cat, 'pokemon', 1, pokemonSample);
    cat.close();
    const db = openDatabases(p);
    expect(db.prepare('SELECT count(*) FROM cat.print').pluck().get()).toBe(0);
    db.close();
  });

  test('that is damaged is not replaced by a job, because the server still has the file open', () => {
    writeFileSync(p.catalogDb, 'garbage '.repeat(1000));
    expect(() => openCatalogDb(p.catalogDb)).toThrow('file is not a database');
  });

  test('takes a catalogue and gives the price references back', async () => {
    const db = openCatalogDb(p.catalogDb);
    const stats = await importCatalog(db, 'pokemon', 1, pokemonSample);
    expect(stats).toEqual({ sets: 3, prints: 6, products: 0, variants: 7, priced: 6 });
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
    await expect(importCatalog(db, 'pokemon', 1, oneCard())).rejects.toThrow(ImportRefused);
    expect(db.prepare('SELECT count(*) FROM print').pluck().get()).toBe(6);
    db.close();
  });

  test('counts products apart from the cards and puts them behind the cards', async () => {
    const db = openCatalogDb(p.catalogDb);
    const stats = await importCatalog(db, 'pokemon', 1, withProducts);
    expect(stats).toEqual({ sets: 4, prints: 6, products: 3, variants: 10, priced: 9 });
    expect(countPrints(db, 'pokemon')).toBe(6);
    const sets = db.prepare(
      `SELECT lang, prints, products FROM card_set WHERE name_alt IN ('Optimale Ordnung', 'Perfect Order')`,
    );
    expect(sets.all()).toEqual([
      { lang: 'de', prints: 4, products: 2 },
      { lang: 'en', prints: 0, products: 1 },
    ]);
    const inOrder = `SELECT p.product FROM print p JOIN card_set s ON s.id = p.set_id WHERE s.lang = 'de' ORDER BY p.number_sort`;
    expect(db.prepare(inOrder).pluck().all()).toEqual([null, null, null, null, 'display', 'etb']);
    db.close();
  });

  test('refuses a catalogue that has lost most of its products', async () => {
    const db = openCatalogDb(p.catalogDb);
    await importCatalog(db, 'pokemon', 1, withProducts);
    await expect(importCatalog(db, 'pokemon', 1, pokemonSample)).rejects.toThrow(
      new ImportRefused('Der neue Katalog hat nur 0 statt bisher 3 Produkte.'),
    );
    expect(db.prepare('SELECT count(product) FROM print').pluck().get()).toBe(3);
    db.close();
  });

  test('lets a handful of products shrink, because the shops drop some now and then', async () => {
    const db = openCatalogDb(p.catalogDb);
    const withTins = (count: number) => async (out: CatalogWriter) => {
      await oneCard()(out);
      for (let id = 1; id <= count; id++) {
        const variants = [{ key: 'product', label: 'Tin' }];
        out.print({
          key: `pokemon/tin/${id}`,
          setKey: 'pokemon/x',
          product: 'tin',
          langs: ['de'],
          name: `Tin ${id}`,
          variants,
        });
      }
    };
    await importCatalog(db, 'pokemon', 1, withTins(20));
    expect(await importCatalog(db, 'pokemon', 1, withTins(10))).toMatchObject({ products: 10 });
    await importCatalog(db, 'pokemon', 1, withTins(100));
    await expect(importCatalog(db, 'pokemon', 1, withTins(79))).rejects.toThrow('nur 79 statt bisher 100 Produkte');
    db.close();
  });

  test('from before there were products keeps its cards until the next import', async () => {
    const old = openCatalogDb(p.catalogDb);
    await importCatalog(old, 'pokemon', 1, pokemonSample);
    const info = { version: '2/v1', day: '2026-12-29', checked: '2026-12-29', notes: [] };
    writeCatalogInfo(old, 'pokemon', info);
    old.exec(`
      DROP INDEX print_product;
      ALTER TABLE print DROP COLUMN product;
      ALTER TABLE card_set DROP COLUMN products;
      UPDATE meta SET value = '2' WHERE key = 'cards-version';
    `);
    old.close();
    const db = openCatalogDb(p.catalogDb);
    expect(db.prepare('SELECT count(*) FROM print WHERE product IS NULL').pluck().get()).toBe(6);
    expect(readCatalogInfo(db, 'pokemon')).toEqual(info);
    expect(await importCatalog(db, 'pokemon', 1, withProducts)).toMatchObject({ prints: 6, products: 3 });
    db.close();
  });

  test('from before there were products forgets that a box was worth the least possible price', async () => {
    const old = openCatalogDb(p.catalogDb);
    await importCatalog(old, 'pokemon', 1, pokemonSample);
    const put = old.prepare(
      `INSERT INTO price (source, product, sub, day, trend, avg7, avg, value, value_day)
       VALUES (:source, :product, '', '2027-01-02', :trend, :avg7, :avg, :value, '2027-01-01')`,
    );
    const slip = { source: 'cardmarket', trend: 2, avg7: null, avg: null, value: 2 };
    put.run({ ...slip, product: 1, avg: 5750 });
    put.run({ ...slip, product: 2 });
    put.run({ ...slip, product: 3, avg: 5750, value: 6000 });
    put.run({ ...slip, product: 4, avg7: 2, avg: 2 });
    put.run({ ...slip, product: 5, source: 'tcgplayer' });
    old.exec(`
      DROP INDEX print_product;
      ALTER TABLE print DROP COLUMN product;
      ALTER TABLE card_set DROP COLUMN products;
      UPDATE meta SET value = '2' WHERE key = 'cards-version';
    `);
    old.close();
    const db = openCatalogDb(p.catalogDb);
    expect(db.prepare('SELECT product, value, value_day FROM price ORDER BY product').raw().all()).toEqual([
      [1, 5750, '2027-01-02'],
      [2, null, null],
      [3, 6000, '2027-01-01'],
      [4, 2, '2027-01-01'],
      [5, 2, '2027-01-01'],
    ]);
    db.close();
  });

  test('refuses keys of another game', async () => {
    const db = openCatalogDb(p.catalogDb);
    await expect(importCatalog(db, 'cyberpunk', 1, pokemonSample)).rejects.toThrow('does not start with cyberpunk/');
    db.close();
  });

  test('refuses names of pictures that the server would not deliver', async () => {
    const db = openCatalogDb(p.catalogDb);
    const importing = (...card: Parameters<typeof oneCard>) => importCatalog(db, 'pokemon', 1, oneCard(...card));
    const allowed = 'Erlaubt sind A bis Z, a bis z, Ziffern, - und _, höchstens 100 Zeichen.';
    await expect(importing('ST01-001.png')).rejects.toThrow(
      `Ungültiger Bildname „ST01-001.png“ bei pokemon/x/1. ${allowed}`,
    );
    await expect(importing('ST01-001', { image: 'st01/001' })).rejects.toThrow(allowed);
    await expect(importing('ST01-001', { foil: { effect: 'rays', mask: 'st01 001' } })).rejects.toThrow(allowed);
    await expect(importing('ST01-001', { image: 'st01_001' })).resolves.toMatchObject({ prints: 1 });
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
