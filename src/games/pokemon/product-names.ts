import { fold } from '#shared/text.ts';
import type { GermanNames } from './names.ts';

// Cardmarket names every product in English only. What is translated here follows the names on German packages and the
// words German shops use. A name is translated as a whole or not at all: half a translation helps nobody.

/** Every term at the place where it is looked for, with what follows a longer one after it. */
const TERMS: [RegExp, string][] = (
  [
    // Cartons, before the boxes that are in them.
    ['(\\d+) (?:half )?booster box case', 'Case ($1 Displays)'],
    ['(\\d+) pokémon center elite trainer box case', 'Case ($1 Pokémon-Center-Top-Trainer-Boxen)'],
    ['(\\d+) elite trainer box case', 'Case ($1 Top-Trainer-Boxen)'],
    ['(\\d+) booster bundle case', 'Case ($1 Boosterbundles)'],
    ['(\\d+) sleeved booster case', 'Case ($1 Sleeved Booster)'],
    ['booster box case', 'Display-Case'],
    ['elite trainer box case', 'Top-Trainer-Box-Case'],

    ['pokémon center elite trainer box', 'Pokémon-Center-Top-Trainer-Box'],
    ['elite trainer box', 'Top-Trainer-Box'],
    ['enhanced booster box', 'Aufgewertetes Display'],
    ['jumbo booster box', 'Jumbo-Display'],
    ['booster box', 'Display'],
    ['booster bundle display', 'Boosterbundle-Display'],
    ['booster bundle', 'Boosterbundle'],
    ['sleeved booster', 'Sleeved Booster'],
    ['jumbo booster', 'Jumbo-Booster'],
    ['boosters?(?: pack)?', 'Booster'],
    ['(fun|sampling|bonus) pack', '$1 Pack'],

    ['build & battle stadium(?: box)?', 'Build & Battle Stadium'],
    ['build & battle box display', 'Build & Battle Box-Display'],
    ['build & battle box', 'Build & Battle Box'],

    ['premium checklane blister', 'Premium-Checklane-Blister'],
    ['checklane blister', 'Checklane-Blister'],
    ['(\\d)-pack blister', '$1er-Blister'],
    ['stage (\\d) blister', 'Phase-$1-Blister'],
    ['blister', 'Blister'],

    ['mini tin display', 'Mini-Tin-Box-Display'],
    ['mini tin', 'Mini-Tin-Box'],
    ['mini tins', 'Mini-Tin-Boxen'],
    ["collector['’]s tin", 'Sammler-Tin-Box'],
    ["collector['’]s tins", 'Sammler-Tin-Boxen'],
    ['pok[ée] ball tin', 'Pokéball-Tin-Box'],
    ['tin', 'Tin-Box'],
    ['tins', 'Tin-Boxen'],

    ['mega battle deck', 'Mega-Kampfdeck'],
    ['league battle deck', 'Liga-Kampfdeck'],
    ['deluxe battle deck', 'Deluxe-Kampfdeck'],
    ['battle deck', 'Kampfdeck'],
    ['theme deck', 'Themendeck'],
    ['battle academy', 'Kampfakademie'],

    ['premium tournament collection', 'Premium-Turnierkollektion'],
    ['ultra[- ]premium collection', 'Ultra-Premium-Kollektion'],
    ['super[- ]premium collection', 'Super-Premium-Kollektion'],
    ['premium collection', 'Premium-Kollektion'],
    ['special collection', 'Spezial-Kollektion'],
    ['tech sticker collection', 'Tech-Sticker-Kollektion'],
    ['binder collection', 'Ordner-Kollektion'],
    ['poster collection', 'Poster-Kollektion'],
    ['figure collection', 'Figuren-Kollektion'],
    ['pin collection', 'Pin-Kollektion'],
    ['collection', 'Kollektion'],
    ['surprise box', 'Überraschungsbox'],
    ['(?:special|gift) box', 'Geschenkbox'],
    ['premium box', 'Premium-Box'],
    ['box', 'Box'],
    ['display', 'Display'],

    ["collector['’]s pin", 'Sammler-Pin'],
    ['pin', 'Pin'],
    ['trainer kit', 'Trainer Kit'],
    ['prerelease pack', 'Prerelease-Pack'],
    ['(dollar tree|costco|general mills)', '$1'],
    ['plus', 'Plus'],
    ['and', 'und'],
    ['(us|eu) version', '$1-Version'],
    ['version (\\d)', 'Version $1'],
    ['(\\d+) cards', '$1 Karten'],
  ] as const
).map(([english, german]) => [new RegExp(`^(?:${english})(?![\\p{L}\\p{N}])`, 'iu'), german]);

/** Words of a name in one piece, for looking up a card: up to the next mark that ends one. */
const WORDS = /^[^\s:,()[\]]+(?: [^\s:,()[\]]+){0,6}/;
/** What stays as it is: the code of a Chinese set in front, and in brackets the first letters of the Pokémon shown. */
const CODE = /^(?:C[A-Za-z0-9.]+C: |\[[A-Z]+\])/;
const EMPTY = /(?<!\p{L})empty /iu;

/** What a card has after the name of its Pokémon, which the name of a product may leave out or write without hyphen. */
const SUFFIXES = [' ex', ' V', '-EX', '-GX'];
const cardName = (english: string, names: GermanNames): string | null => {
  const known = names.card(english) ?? names.card(english.replace(/ (EX|GX)$/, '-$1'));
  if (known) return known;
  for (const suffix of SUFFIXES) {
    const german = names.card(english + suffix);
    if (german?.endsWith(suffix.trim())) return german.slice(0, -suffix.length);
  }
  return null;
};

/** The longest beginning that has a German name. */
const nameAt = (text: string, find: (english: string) => string | null | undefined) => {
  const words = WORDS.exec(text)?.[0].split(' ') ?? [];
  for (let count = words.length; count > 0; count--) {
    const english = words.slice(0, count).join(' ');
    const german = find(english);
    if (german) return { length: english.length, german };
  }
  return null;
};

/** What the shop calls a set. The first one of a series is called like the series. */
export const shopName = (set: string): string => set.replace(/(?<=.) Base Set$/, '');

/** How long the name of the set is at the beginning of `text`, 0 when something else stands there. */
const setAt = (text: string, set: string): number => {
  for (const name of [set, shopName(set)]) {
    const isHere = fold(text.slice(0, name.length)) === fold(name);
    if (isHere && !/^[\p{L}\p{N}]/u.test(text.slice(name.length))) return name.length;
  }
  return 0;
};

/**
 * German name of a product. Words nobody knows stay English, and `isWhole` tells whether there are none. `english` and
 * `german` are the names of its set; without a German one the English one stays. `others` has the German names of all
 * sets by their folded English one.
 */
export const germanProduct = (
  product: string,
  english: string | null,
  german: string | null,
  names: GermanNames,
  others: ReadonlyMap<string, string> = new Map(),
): { name: string; isWhole: boolean } => {
  let rest = product.replace(EMPTY, '');
  let text = '';
  let isWhole = true;
  /** The last word is the name of a card, and what follows joins it: Glurak-ex-Box. */
  let joins = false;
  const add = (part: string, length: number, isCard = false) => {
    if (joins && text.endsWith(' ') && /^\p{Lu}/u.test(part)) text = `${text.slice(0, -1)}-`;
    text += part;
    rest = rest.slice(length);
    joins = isCard && !part.includes(' ');
  };

  while (rest) {
    const code = CODE.exec(rest)?.[0];
    if (code) {
      add(code, code.length);
      continue;
    }
    const gap = /^(?:[^\p{L}\p{N}[]|\[(?![A-Z]+\]))+/u.exec(rest)?.[0];
    if (gap) {
      text += gap;
      rest = rest.slice(gap.length);
      joins &&= gap === ' ';
      continue;
    }
    const set = english ? setAt(rest, english) : 0;
    if (set > 0) {
      add(german ?? rest.slice(0, set), set);
      continue;
    }
    // Sets and series stand first, and two of them with an "&" between. Later on the same words name a deck.
    const other = /^$|& $/.test(text) ? nameAt(rest, (words) => others.get(fold(words))) : null;
    if (other) {
      add(other.german, other.length);
      continue;
    }
    const term = TERMS.find(([pattern]) => pattern.test(rest));
    if (term) {
      const found = term[0].exec(rest)![0];
      add(found.replace(term[0], term[1]), found.length);
      continue;
    }
    const card = nameAt(rest, (words) => cardName(words, names));
    if (card) {
      add(card.german, card.length, true);
      continue;
    }
    const word = /^[\p{L}\p{N}]+/u.exec(rest)![0];
    isWhole &&= /^\d+$/.test(word);
    add(word, word.length);
  }
  text = text.replace(/(?<=Kollektion|Box|deck) Display$/, '-Display');
  return { name: EMPTY.test(product) ? `${text} (leer)` : text, isWhole };
};
