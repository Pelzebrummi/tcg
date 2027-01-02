import type { SearchResult } from '#shared/api.ts';
import { dayOf } from '#shared/days.ts';
import { isProductWord } from '#shared/products.ts';
import { fold, numberSort, shortNumber, splitNumber } from '#shared/text.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { getSettings } from '../settings/service.ts';
import { cardIndex, type IndexedSet, langsOf } from './card-index.ts';
import { readSummaries } from './read.ts';
import { shortQuery, trimWord } from './words.ts';

export interface SearchQuery {
  q: string;
  game?: string;
  lang?: string;
  /** Key of a set. */
  set?: string;
  /** Leaves the other kind out. */
  kind?: 'card' | 'product';
  offset?: number;
}

const PAGE = 60;
/** Every word has one bit of a byte. */
const MAX_WORDS = 8;

const quoted = (text: string): string => `"${text.replaceAll('"', '""')}"`;
const matching = (db: Db, table: 'search' | 'search_short', query: string): number[] =>
  db.prepare(`SELECT rowid FROM cat.${table} WHERE ${table} MATCH ?`).pluck().all(query) as number[];

/**
 * The catalogue has "Mega Lucario ex", "Ho-Oh V" and "Glurak-GX", while cards say "Mega-Lucario-ex" and people type
 * either: the ending with a space or a hyphen, or no hyphens at all.
 */
const spellings = (name: string): string[] => {
  const beforeEnding = /[- ](?=[^- ]*$)/;
  const all = [name, name.replace(beforeEnding, ' '), name.replace(beforeEnding, '-'), name.replaceAll('-', ' ')];
  return [...new Set(all)];
};

/** Prints with a name that contains the word. The code S-P has only one spelling, or it would fit "Lillys Piepi". */
const byName = (db: Db, word: string, isCode: boolean): number[] => {
  const all = isCode ? [word] : spellings(word);
  if ([...word].length >= 3) return matching(db, 'search', all.map(quoted).join(' OR '));
  const terms = shortQuery(word);
  return terms.length > 0 ? matching(db, 'search_short', terms.map(quoted).join(' ')) : [];
};

/** Prints that are called exactly like this, as printed or in German. */
const byWholeName = (db: Db, names: readonly string[]): number[] =>
  names.length > 0 ? matching(db, 'search', names.map((name) => quoted(`\n${name}\n`)).join(' OR ')) : [];

/** Cyberpunk prints β005a. German keyboards do not have the sign, so people type a letter that looks like it. */
const withBeta = (number: string): string => number.replace(/^(?:b|ss)(?=\d{3}[a-z]?$)/, 'β');

/**
 * Prints with a number, and whether it is printed without further letters: 5 finds TG05, but not exactly.
 * "199/1" already finds 199/165, because people see results while they type.
 */
const byNumber = (db: Db, word: string): [id: number, exact: number][] => {
  const [number, total] = splitNumber(word);
  if (!/\d/.test(number)) return [];
  const spelled = [number, withBeta(number)].map(shortNumber);
  const digits = /^\d/.test(number) ? [numberSort(number) % 1e8] : [];
  const start = shortNumber(total);
  const printed = `AND instr(number, '/') > 0 AND substr(ltrim(substr(number, instr(number, '/') + 1), '0'), 1, ?) = ?`;
  return db
    .prepare(
      `SELECT id, number_short IN (?, ?) FROM cat.print
       WHERE (number_short IN (?, ?) ${digits.length > 0 ? 'OR number_sort % 100000000 = ?' : ''}) ${start ? printed : ''}`,
    )
    .raw()
    .all(...spelled, ...spelled, ...digits, ...(start ? [start.length, start] : [])) as [number, number][];
};

/**
 * Single letters and plain numbers must be a whole word of the set's name, or they would fit nearly every set. So must
 * a word like Tin, which is a part of Destinos.
 */
const inSetName = (set: IndexedSet, word: string): boolean =>
  word.length >= 3 && !/^\d+$/.test(word) && !isProductWord(word)
    ? set.names.some((name) => name.includes(word))
    : set.words.has(word);

interface Terms {
  words: string[];
  /** What the whole name of the wanted card might be: the text with and without numbers and set codes. */
  names: string[];
  /** Short name of the language behind the code of a set, where cards have it: "MEW DE 199/165". */
  lang: string | undefined;
}

/** `langs` are the short names that languages have on cards. */
const termsOf = (q: string, codes: ReadonlySet<string | null>, langs: ReadonlySet<string>): Terms => {
  const typed = fold(q.replace(/\p{C}/gu, ' '))
    .replace(/ ?\/ ?/g, '/')
    .split(' ')
    .map((typed) => ({ typed, word: trimWord(typed) }))
    .filter(({ word }) => word)
    .filter(({ word }, i, all) => all.findIndex((other) => other.word === word) === i)
    .slice(0, MAX_WORDS);
  const langAt = typed.findIndex(({ word }, i) => langs.has(word) && codes.has(typed[i - 1]?.word ?? ''));
  const parts = typed.filter((_, i) => i !== langAt);
  const letters = parts.filter(({ word }) => !/\d/.test(word));
  const names = [parts, letters, letters.filter(({ word }) => !codes.has(word))]
    .map((list) => list.map(({ typed }) => typed).join(' '))
    .flatMap(spellings);
  return {
    words: parts.map(({ word }) => word),
    names: [...new Set(names)].filter(Boolean),
    lang: typed[langAt]?.word,
  };
};

/**
 * All matching prints, best first. Every word must fit a name, the number, or the code or name of the set.
 * Exact numbers and names come first, then matches that need the set's name last, within that cards before products or
 * the other way round when a word asks for a product, the preferred language or the one behind the code, then the newest
 * set, and there the shortest name of a type of product.
 */
const findIds = (
  { db, games }: Pick<AppContext, 'db' | 'games'>,
  { q, game, lang, set: setKey, kind }: SearchQuery,
  preferred: Record<string, string>,
): number[] => {
  const index = cardIndex(db);
  const languages = games.flatMap(({ meta }) =>
    meta.languages.map(({ short, code }) => ({ game: meta.id, short: fold(short), code })),
  );
  const codes = new Set(index.sets.map((set) => set.code));
  const { words, names, lang: short } = termsOf(q, codes, new Set(languages.map((entry) => entry.short)));
  /** The language behind the code, by game, because each may mean another one by the same letters. */
  const printed = new Map(languages.filter((entry) => entry.short === short).map(({ game, code }) => [game, code]));
  if (words.length === 0 && !setKey) return [];

  const size = Math.max(0, index.maxId - index.minId + 1);
  const all = 2 ** words.length - 1;
  const isProductWanted = words.some((word) => word.split('-').some(isProductWord));
  /** Bit i: the print itself fits word i. */
  const fits = new Uint8Array(size);
  const exact = new Uint8Array(size);
  words.forEach((word, i) => {
    for (const id of byName(db, word, codes.has(word))) fits[id - index.minId]! |= 1 << i;
    for (const [id, same] of byNumber(db, word)) {
      fits[id - index.minId]! |= 1 << i;
      // "151 Tin" means the set, not a card with that number.
      if (!isProductWanted) exact[id - index.minId]! += same;
    }
  });
  for (const id of byWholeName(db, names)) exact[id - index.minId]!++;
  /** Bit i: word i is in the name of any set. */
  const inSets = words.reduce(
    (mask, word, i) => (index.sets.some((set) => inSetName(set, word)) ? mask | (1 << i) : mask),
    0,
  );

  const ranks: number[][] = [];
  for (const set of index.sets) {
    if ((game && set.game !== game) || (setKey && set.key !== setKey)) continue;
    let code = 0;
    let named = 0;
    words.forEach((word, i) => {
      if (set.code === word) code |= 1 << i;
      else if (inSetName(set, word)) named |= 1 << i;
    });
    for (const [which, ids] of [
      ['card', set.prints],
      ['product', set.shortestFirst],
    ] as const) {
      if (kind && kind !== which) continue;
      const isProduct = which === 'product';
      for (const id of ids) {
        const fit = fits[id - index.minId]!;
        if ((fit | code | named) !== all) continue;
        // Products are called after a set, often after another than their own. That alone must not bring them to the front.
        const own = (isProduct && !isProductWanted ? fit & ~inSets : fit) | code;
        const langs = langsOf(index, set, id);
        if (lang && !langs.includes(lang)) continue;
        const foreign = words.length > 0 && !langs.includes(printed.get(set.game) ?? preferred[set.game] ?? '');
        const rank =
          (words.length + 1 - exact[id - index.minId]!) * 8 +
          (own === all ? 0 : 4) +
          (isProduct === isProductWanted ? 0 : 2) +
          (foreign ? 1 : 0);
        ranks[rank] ??= [];
        ranks[rank].push(id);
      }
    }
  }
  return ranks.flat();
};

export const searchPrints = (
  ctx: Pick<AppContext, 'db' | 'games' | 'now'>,
  userId: number,
  query: SearchQuery,
): SearchResult => {
  const offset = query.offset ?? 0;
  // One transaction, so that an import finishing right now cannot mix old and new ids.
  return ctx.db.transaction(() => {
    const ids = findIds(ctx, query, getSettings(ctx.db, userId).preferredLang);
    return {
      prints: readSummaries(ctx.db, ids.slice(offset, offset + PAGE), userId, dayOf(ctx.now())),
      next: ids.length > offset + PAGE ? offset + PAGE : null,
    };
  })();
};
