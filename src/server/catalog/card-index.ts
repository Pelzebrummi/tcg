import { fold } from '#shared/text.ts';
import type { Db } from '../db/open.ts';
import { trimWord } from './words.ts';

export interface IndexedSet {
  id: number;
  key: string;
  game: string;
  /** Folded printed code, SM1+ as sm1 like a word of the search. */
  code: string | null;
  /** Folded names. */
  names: string[];
  /** Words of the names. */
  words: Set<string>;
  /** Internal ids of the cards, by number. */
  prints: number[];
  /** Those of the sealed products, by type and name. */
  products: number[];
  /** The same by type and length of the name: a search finds the plain box before the one of a single shop. */
  shortestFirst: number[];
  /** Languages of all prints, or null when they differ and have to be looked up in mixedLangs. */
  langs: string[] | null;
}

/** The order of all prints in memory, because sorting tens of thousands of matches in SQL takes too long. */
export interface CardIndex {
  /** Newest first. */
  sets: IndexedSet[];
  /** Languages of the prints of sets with different languages. */
  mixedLangs: Map<number, string[]>;
  /** Smallest and largest print id. */
  minId: number;
  maxId: number;
}

interface SetRow {
  id: number;
  key: string;
  game: string;
  code: string | null;
  name: string;
  name_alt: string | null;
  prints: string;
  first_langs: string;
  last_langs: string;
}

const build = (db: Db): CardIndex => {
  const rows = db
    .prepare(
      `SELECT s.id, s.key, s.game, s.code, s.name, s.name_alt, p.prints,
         (SELECT min(langs) FROM cat.print WHERE set_id = s.id) AS first_langs,
         (SELECT max(langs) FROM cat.print WHERE set_id = s.id) AS last_langs
       FROM cat.card_set s JOIN (
         SELECT set_id, json_group_array(id) AS prints
         FROM (SELECT set_id, id FROM cat.print ORDER BY set_id, number_sort, id) GROUP BY set_id
       ) p ON p.set_id = s.id
       ORDER BY s.released DESC, s.name, s.id`,
    )
    .all() as SetRow[];
  const index: CardIndex = { sets: [], mixedLangs: new Map(), minId: Number.MAX_SAFE_INTEGER, maxId: 0 };
  const langsOfSet = db.prepare('SELECT id, langs FROM cat.print WHERE set_id = ?').raw();
  const productsBy = (order: string): Map<number, number[]> => {
    const sealed = db
      .prepare(`SELECT set_id, id FROM cat.print WHERE product IS NOT NULL ORDER BY number_sort, ${order}, id`)
      .raw()
      .all() as [set: number, id: number][];
    const bySet = new Map<number, number[]>();
    for (const [set, id] of sealed) {
      const ids = bySet.get(set);
      if (ids) ids.push(id);
      else bySet.set(set, [id]);
    }
    return bySet;
  };
  const byName = productsBy('name');
  const byLength = productsBy('length(name), name');
  for (const row of rows) {
    const all = JSON.parse(row.prints) as number[];
    for (const id of all) {
      if (id < index.minId) index.minId = id;
      if (id > index.maxId) index.maxId = id;
    }
    const products = byName.get(row.id) ?? [];
    const isProduct = new Set(products);
    const uniform = row.first_langs === row.last_langs;
    if (!uniform) {
      for (const [id, langs] of langsOfSet.all(row.id) as [number, string][])
        index.mixedLangs.set(id, langs.split(','));
    }
    const names = [row.name, row.name_alt].filter((name) => name !== null).map(fold);
    index.sets.push({
      id: row.id,
      key: row.key,
      game: row.game,
      code: row.code === null ? null : trimWord(fold(row.code)),
      names,
      words: new Set(names.flatMap((name) => name.split(/[^\p{L}\p{N}]+/u))),
      prints: all.filter((id) => !isProduct.has(id)),
      products,
      shortestFirst: byLength.get(row.id) ?? [],
      langs: uniform ? row.first_langs.split(',') : null,
    });
  }
  return index;
};

interface Cached {
  /** Changes with every commit of another connection. */
  data: number;
  /** Changes with every import of cards. */
  cards: string | undefined;
  index: CardIndex;
}

const cache = new WeakMap<Db, Cached>();

/** Built on first use and again after an import. New prices do not matter. */
export const cardIndex = (db: Db): CardIndex => {
  const data = db.pragma('cat.data_version', { simple: true }) as number;
  const known = cache.get(db);
  if (known?.data === data) return known.index;
  const cards = db.prepare(`SELECT value FROM cat.meta WHERE key = 'cards-revision'`).pluck().get() as
    | string
    | undefined;
  const index = known && known.cards === cards ? known.index : build(db);
  cache.set(db, { data, cards, index });
  return index;
};

export const langsOf = (index: CardIndex, set: IndexedSet, printId: number): readonly string[] =>
  set.langs ?? index.mixedLangs.get(printId) ?? [];
