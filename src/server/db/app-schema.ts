import type { Database } from 'better-sqlite3';

/**
 * Schema of app.db, the owner's data. One entry per version, applied in order, each in the same transaction.
 * Never change an entry that has been released; add a new one.
 */
export const APP_MIGRATIONS: ((db: Database) => void)[] = [
  (db) => {
    db.exec(`
      CREATE TABLE user (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password TEXT NOT NULL,
        admin INTEGER NOT NULL DEFAULT 0,
        settings TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE session (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        device TEXT NOT NULL,
        created_at TEXT NOT NULL,
        seen_at TEXT NOT NULL
      ) STRICT, WITHOUT ROWID;
      CREATE INDEX session_user ON session(user_id);

      -- One line of the collection. Never deleted: removed_at hides it, so history and undo keep working.
      -- facts is a copy of the card's data (CardFacts plus variant label, finish and edition) for the time when the
      -- catalogue is missing or no longer knows the print, and the only source for cards entered by hand.
      CREATE TABLE entry (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        game TEXT NOT NULL,
        print_key TEXT NOT NULL,
        variant_key TEXT NOT NULL,
        lang TEXT NOT NULL,
        condition TEXT NOT NULL,
        grader TEXT,
        grade TEXT,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        location TEXT,
        note TEXT,
        paid INTEGER,
        paid_on TEXT,
        own_price INTEGER,
        own_price_day TEXT,
        photo TEXT,
        facts TEXT NOT NULL,
        added_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        removed_at TEXT
      ) STRICT;
      CREATE INDEX entry_user ON entry(user_id) WHERE removed_at IS NULL;
      CREATE INDEX entry_print ON entry(print_key);

      -- Value of one piece on each day, for the history of the collection. day counts from 1970-01-01.
      CREATE TABLE entry_day (
        entry_id INTEGER NOT NULL REFERENCES entry(id) ON DELETE CASCADE,
        day INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        value INTEGER,
        PRIMARY KEY (entry_id, day)
      ) STRICT, WITHOUT ROWID;
      CREATE INDEX entry_day_day ON entry_day(day);

      -- Every change with the full rows before and after it, for undo.
      CREATE TABLE change (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        request_id TEXT,
        rows_before TEXT NOT NULL,
        rows_after TEXT NOT NULL,
        created_at TEXT NOT NULL,
        undone_at TEXT
      ) STRICT;
      CREATE UNIQUE INDEX change_request ON change(user_id, request_id) WHERE request_id IS NOT NULL;

      CREATE TABLE scan (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        state TEXT NOT NULL,
        message TEXT,
        result TEXT,
        created_at TEXT NOT NULL,
        closed_at TEXT
      ) STRICT, WITHOUT ROWID;
      CREATE INDEX scan_open ON scan(user_id, created_at) WHERE closed_at IS NULL;

      CREATE TABLE report (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        config TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
      CREATE INDEX report_user ON report(user_id);

      -- Outcome of the last run of every background job.
      CREATE TABLE job (
        id TEXT PRIMARY KEY,
        state TEXT NOT NULL,
        message TEXT,
        day TEXT,
        finished_at TEXT NOT NULL
      ) STRICT, WITHOUT ROWID;
    `);
  },
  (db) => {
    db.exec(`
      -- Sums of entry_day over the whole collection of a person, for past days. Filled when they are first needed.
      CREATE TABLE user_day (
        user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        day INTEGER NOT NULL,
        value INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        without_price INTEGER NOT NULL,
        PRIMARY KEY (user_id, day)
      ) STRICT, WITHOUT ROWID;
    `);
  },
  (db) => {
    db.exec(`
      -- Browsers in which an account was signed in to. Wrong passwords from elsewhere do not lock them out.
      CREATE TABLE known_browser (
        token_hash TEXT NOT NULL,
        user_id INTEGER NOT NULL REFERENCES user(id) ON DELETE CASCADE,
        seen_at TEXT NOT NULL,
        PRIMARY KEY (token_hash, user_id)
      ) STRICT, WITHOUT ROWID;
      CREATE INDEX known_browser_user ON known_browser(user_id);
    `);
  },
  (db) => {
    db.exec(`
      -- The change this one took back. Null for all others, and for what was taken back before this column existed.
      ALTER TABLE change ADD COLUMN undoes INTEGER;

      -- Where pieces went with each change, in the order of id: to the collection (without from_id), out of it (without
      -- to_id), or from one entry to another, because one was split or two became one. An undo is the same backwards.
      CREATE TABLE entry_move (
        id INTEGER PRIMARY KEY,
        change_id INTEGER NOT NULL REFERENCES change(id) ON DELETE CASCADE,
        from_id INTEGER REFERENCES entry(id) ON DELETE CASCADE,
        to_id INTEGER REFERENCES entry(id) ON DELETE CASCADE,
        quantity INTEGER NOT NULL,
        day INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX entry_move_change ON entry_move(change_id);
      CREATE INDEX entry_move_from ON entry_move(from_id);
      CREATE INDEX entry_move_to ON entry_move(to_id);
      CREATE INDEX entry_move_day ON entry_move(day);
    `);
    // facts now also say what of the basis is up to the owner: 'own', or print, variant and deduction, its first parts.
    const known = db.prepare(
      `SELECT id, facts ->> '$.basis.key' AS key, facts ->> '$.basis.since' AS since FROM entry
       WHERE facts ->> '$.basis.key' IS NOT NULL`,
    );
    const put = db.prepare("UPDATE entry SET facts = json_set(facts, '$.piece', json(?)) WHERE id = ?");
    for (const { id, key, since } of known.all() as { id: number; key: string; since: number }[])
      put.run(JSON.stringify({ key: key.split('|').slice(0, 3).join('|'), since }), id);
  },
];
