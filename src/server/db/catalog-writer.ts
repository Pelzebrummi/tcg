import { gzipSync } from 'node:zlib';
import type { CatalogWriter, PriceRef } from '#games/types.ts';
import { productSort } from '#shared/products.ts';
import { fold, numberSort, shortNumber } from '#shared/text.ts';
import { shortTerms } from '../catalog/words.ts';
import type { Db } from './open.ts';

export interface ImportStats {
  sets: number;
  /** Cards. Products are counted apart from them. */
  prints: number;
  products: number;
  variants: number;
  priced: number;
}

export class ImportRefused extends Error {}

/** What a module may call a picture. The name becomes part of an address and of a path. */
export const IMAGE_NAME = /^[A-Za-z0-9_-]{1,100}$/;

const countOf =
  (column: 'prints' | 'products') =>
  (db: Db, game: string): number =>
    db.prepare(`SELECT coalesce(sum(${column}), 0) FROM card_set WHERE game = ?`).pluck().get(game) as number;

/** Current number of cards of a game. */
export const countPrints = countOf('prints');

/** Current number of sealed products of a game. */
export const countProducts = countOf('products');

/** Key under which previousPrices() lists a variant. */
export const priceKey = (printKey: string, variantKey: string): string => `${printKey}|${variantKey}`;

/** Text for the name search. Only the card's own names stand between line breaks, so that a whole name can be found. */
const searchNames = (own: (string | null)[], aka: string[]): string => {
  const names = new Set(own.filter((name) => name !== null).map(fold));
  const others = new Set(aka.map(fold)).difference(names);
  return `\n${[...names].join('\n')}\n${[...others].map((name) => `\t${name}`).join('')}`;
};

export const readPriceRefs = (db: Db, game: string, under = ''): Map<string, PriceRef> => {
  const rows = db
    .prepare(
      `SELECT p.key AS print, v.key AS variant, v.cm_product, v.cm_sub, v.tcg_product, v.tcg_sub, v.estimate
       FROM variant v JOIN print p ON p.id = v.print_id
       WHERE p.game = ? AND p.key >= ? AND p.key < ? AND (v.cm_product IS NOT NULL OR v.tcg_product IS NOT NULL)`,
    )
    .iterate(game, under, `${under}\u{10ffff}`) as Iterable<{
    print: string;
    variant: string;
    cm_product: number | null;
    cm_sub: string | null;
    tcg_product: number | null;
    tcg_sub: string | null;
    estimate: number;
  }>;
  const refs = new Map<string, PriceRef>();
  for (const row of rows) {
    refs.set(priceKey(row.print, row.variant), {
      ...(row.cm_product !== null && { cardmarket: { product: row.cm_product, alt: row.cm_sub === 'alt' } }),
      ...(row.tcg_product !== null && { tcgplayer: { product: row.tcg_product, sub: row.tcg_sub ?? '' } }),
      ...(row.estimate === 1 && { estimate: true }),
    });
  }
  return refs;
};

/**
 * "012" of "7K012" in the set 7K. A code without letters or without digits may be the beginning of the number itself:
 * SWSH001 is a number of the set SWSH.
 */
const behindCode = (number: string, code: string): string =>
  /\d/.test(code) && /\p{L}/u.test(code) && number.toUpperCase().startsWith(code.toUpperCase())
    ? number.slice(code.length).replace(/^[^\p{L}\d]+/u, '')
    : number;

/**
 * Replaces the catalogue of one game in a single transaction. Readers see the old catalogue until everything is
 * written, and an interrupted or implausible import leaves it as it was.
 */
export const importCatalog = async (
  db: Db,
  game: string,
  minPrints: number,
  load: (out: CatalogWriter) => Promise<void>,
): Promise<ImportStats> => {
  const before = { prints: countPrints(db, game), products: countProducts(db, game) };
  const stats: ImportStats = { sets: 0, prints: 0, products: 0, variants: 0, priced: 0 };

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('DELETE FROM search WHERE rowid IN (SELECT id FROM print WHERE game = ?)').run(game);
    db.prepare('DELETE FROM search_short WHERE rowid IN (SELECT id FROM print WHERE game = ?)').run(game);
    db.prepare('DELETE FROM variant WHERE print_id IN (SELECT id FROM print WHERE game = ?)').run(game);
    db.prepare('DELETE FROM print WHERE game = ?').run(game);
    db.prepare('DELETE FROM card_text WHERE set_id IN (SELECT id FROM card_set WHERE game = ?)').run(game);
    db.prepare('DELETE FROM card_set WHERE game = ?').run(game);
    db.prepare('DELETE FROM moved WHERE game = ?').run(game);

    const addSet = db.prepare(
      `INSERT INTO card_set (key, game, lang, name, name_alt, code, series, released)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const addPrint = db.prepare(
      `INSERT INTO print (key, game, set_id, product, langs, name, name_alt, number, number_short, number_sort, rarity,
         rarity_rank, category, artist, image, attrs, card_group, refs, reprint)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const addVariant = db.prepare(
      `INSERT INTO variant (print_id, position, key, label, finish, edition, stamp, tell, image, foil, is_default,
         cm_product, cm_sub, tcg_product, tcg_sub, estimate)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const addNames = db.prepare('INSERT INTO search (rowid, names) VALUES (?, ?)');
    const addShort = db.prepare('INSERT INTO search_short (rowid, terms) VALUES (?, ?)');
    const addText = db.prepare('INSERT OR REPLACE INTO card_text VALUES (?, ?)');
    const addMoved = db.prepare('INSERT OR REPLACE INTO moved VALUES (?, ?, ?)');

    const sets = new Map<string, { id: number; code: string; prints: number; products: number }>();
    const setOf = (key: string) => {
      const set = sets.get(key);
      if (!set) throw new Error(`Set ${key} was not written before its prints`);
      return set;
    };
    const own = (key: string) => {
      if (!key.startsWith(`${game}/`)) throw new Error(`Key ${key} does not start with ${game}/`);
      return key;
    };

    await load({
      set: (s) => {
        const { lastInsertRowid } = addSet.run(
          own(s.key),
          game,
          s.lang,
          s.name,
          s.nameAlt && s.nameAlt !== s.name ? s.nameAlt : null,
          s.code ?? null,
          s.series ?? null,
          s.released ?? null,
        );
        sets.set(s.key, { id: Number(lastInsertRowid), code: s.code ?? '', prints: 0, products: 0 });
        stats.sets++;
      },
      print: (p) => {
        const set = setOf(p.setKey);
        if (p.langs.length === 0) throw new Error(`Print ${p.key} has no language`);
        if (p.variants.length === 0) throw new Error(`Print ${p.key} has no variant`);
        for (const name of [p.image, ...p.variants.flatMap((v) => [v.image, v.foil?.mask])]) {
          // German, because such names come from the source and the owner may read this one day.
          if (typeof name === 'string' && !IMAGE_NAME.test(name)) {
            throw new Error(
              `Ungültiger Bildname „${name}“ bei ${p.key}. Erlaubt sind A bis Z, a bis z, Ziffern, - und _, höchstens 100 Zeichen.`,
            );
          }
        }
        const nameAlt = p.nameAlt && p.nameAlt !== p.name ? p.nameAlt : null;
        const id = Number(
          addPrint.run(
            own(p.key),
            game,
            set.id,
            p.product ?? null,
            p.langs.join(','),
            p.name,
            nameAlt,
            p.number ?? null,
            p.number ? shortNumber(p.number) : null,
            p.product ? productSort(p.product) : numberSort(p.number ? behindCode(p.number, set.code) : null),
            p.rarity ?? null,
            p.rarityRank ?? 0,
            p.category ?? null,
            p.artist ?? null,
            p.image ?? null,
            JSON.stringify(p.attrs ?? {}),
            p.group ?? null,
            JSON.stringify(p.refs ?? {}),
            p.reprint ? 1 : 0,
          ).lastInsertRowid,
        );
        const names = searchNames([p.name, nameAlt], p.aka ?? []);
        addNames.run(id, names);
        addShort.run(id, [...shortTerms(names)].join(' '));
        const chosen = Math.max(
          0,
          p.variants.findIndex((v) => v.isDefault),
        );
        const keys = new Set<string>();
        p.variants.forEach((v, position) => {
          if (keys.has(v.key)) throw new Error(`Variant ${v.key} appears twice in ${p.key}`);
          keys.add(v.key);
          addVariant.run(
            id,
            position,
            v.key,
            v.label,
            v.finish ?? null,
            v.edition ?? null,
            v.stamp ?? null,
            v.tell ?? null,
            v.image ?? null,
            v.foil ? JSON.stringify(v.foil) : null,
            position === chosen ? 1 : 0,
            v.price?.cardmarket?.product ?? null,
            v.price?.cardmarket ? (v.price.cardmarket.alt ? 'alt' : '') : null,
            v.price?.tcgplayer?.product ?? null,
            v.price?.tcgplayer?.sub ?? null,
            v.price?.estimate ? 1 : 0,
          );
          stats.variants++;
          if (v.price?.cardmarket || v.price?.tcgplayer) stats.priced++;
        });
        const kind = p.product ? 'products' : 'prints';
        set[kind]++;
        stats[kind]++;
      },
      text: (setKey, cards) => {
        addText.run(setOf(setKey).id, gzipSync(JSON.stringify(cards)));
      },
      moved: (oldKey, newKey) => {
        addMoved.run(own(oldKey), own(newKey), game);
      },
    });

    if (stats.prints < minPrints) {
      throw new ImportRefused(`Der Katalog enthält nur ${stats.prints} Karten, erwartet sind mindestens ${minPrints}.`);
    }
    // Of a handful of products the shops may drop more than a fifth. That must not keep new cards away.
    const few = Math.max(before.products - 10, 1);
    for (const [kind, name, least] of [
      ['prints', 'Karten', before.prints * 0.8],
      ['products', 'Produkte', Math.min(before.products * 0.8, few)],
    ] as const) {
      if (stats[kind] >= least) continue;
      throw new ImportRefused(`Der neue Katalog hat nur ${stats[kind]} statt bisher ${before[kind]} ${name}.`);
    }
    const setCounts = db.prepare('UPDATE card_set SET prints = ?, products = ? WHERE id = ?');
    for (const set of sets.values()) setCounts.run(set.prints, set.products, set.id);
    // Tells readers that the cards have changed and not only the prices.
    db.exec(`INSERT INTO meta VALUES ('cards-revision', 1) ON CONFLICT (key) DO UPDATE SET value = value + 1`);
    db.exec('COMMIT');
  } catch (error) {
    if (db.inTransaction) db.exec('ROLLBACK');
    throw error;
  }
  db.pragma('wal_checkpoint(TRUNCATE)');
  return stats;
};
