import type { Database } from 'better-sqlite3';

/** Raise when the card tables change. They are dropped and filled again by the next import; prices stay. */
export const CARDS_VERSION = 3;

/** What a version has added to the one before. It comes to the tables as they are, so the cards stay in use meanwhile. */
const ADDED: Record<string, string> = {
  3: `ALTER TABLE card_set ADD COLUMN products INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE print ADD COLUMN product TEXT;
      CREATE INDEX print_product ON print(set_id) WHERE product IS NOT NULL;
      -- Some sealed products counted as worth the least possible price, which is no trend of theirs.
      UPDATE price SET value = avg, value_day = iif(avg IS NULL, NULL, day)
      WHERE source = 'cardmarket' AND value = 2 AND avg7 IS NULL AND avg30 IS NULL;`,
};

const CARDS = ['search', 'search_short', 'variant', 'print', 'card_set', 'card_text', 'moved'];

/**
 * Schema of catalog.db: everything that comes from outside. All of it can be fetched again, except price_day.
 * Only background jobs write here, each in one transaction, so readers always see a complete state.
 */
export const prepareCatalog = (db: Database): void => {
  db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;

      -- Published prices, one row per product and finish. For cardmarket sub is '' or 'alt', for tcgplayer the
      -- subtype name. value is the result of marketValue in euro cents and value_day the day it was confirmed;
      -- both stay when a later file has no figure for the product.
      CREATE TABLE IF NOT EXISTS price (
        source TEXT NOT NULL,
        product INTEGER NOT NULL,
        sub TEXT NOT NULL,
        day TEXT NOT NULL,
        trend INTEGER,
        avg7 INTEGER,
        avg30 INTEGER,
        avg INTEGER,
        low INTEGER,
        value INTEGER,
        value_day TEXT,
        flags TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (source, product, sub)
      ) STRICT, WITHOUT ROWID;

      -- History of products worth at least 50 cents, one row per noticeable change. day counts from 1970-01-01.
      CREATE TABLE IF NOT EXISTS price_day (
        source TEXT NOT NULL,
        product INTEGER NOT NULL,
        sub TEXT NOT NULL,
        day INTEGER NOT NULL,
        value INTEGER NOT NULL,
        PRIMARY KEY (source, product, sub, day)
      ) STRICT, WITHOUT ROWID;

      -- Dollars per euro.
      CREATE TABLE IF NOT EXISTS rate (day TEXT PRIMARY KEY, usd REAL NOT NULL) STRICT, WITHOUT ROWID;
    `);
    const version = db.prepare(`SELECT value FROM meta WHERE key = 'cards-version'`).pluck().get();
    if (version === String(CARDS_VERSION)) return;
    const setVersion = db.prepare(`INSERT OR REPLACE INTO meta VALUES ('cards-version', ?)`);
    if (version === String(CARDS_VERSION - 1) && ADDED[CARDS_VERSION]) {
      db.exec(ADDED[CARDS_VERSION]);
      setVersion.run(String(CARDS_VERSION));
      return;
    }
    for (const table of CARDS) db.exec(`DROP TABLE IF EXISTS ${table}`);
    db.exec(`
      DELETE FROM meta WHERE key LIKE 'catalog:%';

      CREATE TABLE card_set (
        id INTEGER PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        game TEXT NOT NULL,
        lang TEXT NOT NULL,
        name TEXT NOT NULL,
        name_alt TEXT,
        code TEXT,
        series TEXT,
        released TEXT,
        prints INTEGER NOT NULL DEFAULT 0,   -- cards only
        products INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE INDEX set_list ON card_set(game, lang, released);

      CREATE TABLE print (
        id INTEGER PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        game TEXT NOT NULL,
        set_id INTEGER NOT NULL,
        product TEXT,                 -- ProductType, null for a card
        langs TEXT NOT NULL,          -- comma separated, main language first
        name TEXT NOT NULL,
        name_alt TEXT,
        number TEXT,
        number_short TEXT,            -- shortNumber(number)
        number_sort INTEGER NOT NULL, -- productSort(product) for a product
        rarity TEXT,
        rarity_rank INTEGER NOT NULL,
        category TEXT,
        artist TEXT,
        image TEXT,
        attrs TEXT NOT NULL,          -- JSON
        card_group TEXT,
        refs TEXT NOT NULL,           -- JSON
        reprint INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX print_set ON print(set_id, number_sort);
      CREATE INDEX print_langs ON print(set_id, langs);
      CREATE INDEX print_product ON print(set_id) WHERE product IS NOT NULL;
      CREATE INDEX print_group ON print(card_group) WHERE card_group IS NOT NULL;
      CREATE INDEX print_image ON print(image) WHERE image IS NOT NULL;
      CREATE INDEX print_number ON print(number_short, number);
      -- The digits of a number without letters in front, so that 500 finds "No. 500" and 11 finds "β011".
      CREATE INDEX print_digits ON print(number_sort % 100000000, number_short, number);

      CREATE TABLE variant (
        print_id INTEGER NOT NULL,
        position INTEGER NOT NULL,
        key TEXT NOT NULL,
        label TEXT NOT NULL,
        finish TEXT,
        edition TEXT,
        stamp TEXT,
        tell TEXT,
        image TEXT,
        foil TEXT,                    -- JSON
        is_default INTEGER NOT NULL,
        cm_product INTEGER,
        cm_sub TEXT,
        tcg_product INTEGER,
        tcg_sub TEXT,
        estimate INTEGER NOT NULL,
        PRIMARY KEY (print_id, position)
      ) STRICT, WITHOUT ROWID;
      CREATE INDEX variant_image ON variant(image) WHERE image IS NOT NULL;

      -- Printed text of a whole set: gzipped JSON, Record<print key, CardText>.
      CREATE TABLE card_text (set_id INTEGER PRIMARY KEY, body BLOB NOT NULL) STRICT;

      CREATE TABLE moved (old_key TEXT PRIMARY KEY, new_key TEXT NOT NULL, game TEXT NOT NULL) STRICT, WITHOUT ROWID;
      CREATE INDEX moved_new ON moved(new_key);

      -- Folded names of a print; rowid is print.id. The printed name and name_alt stand between line breaks, further
      -- names follow after tabs. The trigram index finds parts of words in every script.
      CREATE VIRTUAL TABLE search USING fts5(names, tokenize = 'trigram', content = '', contentless_delete = 1);

      -- The same for search terms of one and two characters: shortTerms of the names, separated by spaces.
      CREATE VIRTUAL TABLE search_short USING fts5(
        terms, tokenize = 'ascii', content = '', contentless_delete = 1, detail = none
      );
    `);
    setVersion.run(String(CARDS_VERSION));
  })();
};
