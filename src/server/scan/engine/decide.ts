import type { GameModule } from '#games/types.ts';
import { shortNumber } from '#shared/text.ts';
import type { Recognition } from '../types.ts';
import { languageOf } from './language.ts';
import type { Print } from './prints.ts';

/** A print and how similar its picture is to the photo. */
export interface Match {
  print: Print;
  similarity: number;
  variantKey: string | null;
}

// All limits were measured with several hundred photos. The similarities belong to the matcher in use.
/** Below this the picture found is often another card. */
const SIMILAR = 0.88;
/** Pictures further behind the best one show something else, whatever number they have. */
export const WINDOW = 0.08;
export const NUMBER_BONUS = 0.1;
const LANGUAGE_PENALTY = 0.1;
const REPRINT_PENALTY = 0.02;
/** For another than the preferred language, when nothing tells the language. */
const FOREIGN_PENALTY = 0.02;
/** Distance to the next card that makes the first one certain. */
const LEAD = 0.05;
/** Points by which the printed words must favour a language. */
const WORDS_LEAD = 2;
/** Lead of the best picture in one script that proves the script. */
const SCRIPT_LEAD = 0.03;
const MOST = 12;

/** Languages whose cards look different from all others. The western ones cannot be told apart by their pictures. */
const SCRIPTS = new Set(['ja', 'ko', 'th', 'id', 'zh-Hans', 'zh-Hant']);
const scriptOf = (print: Print): string => print.langs.find((lang) => SCRIPTS.has(lang)) ?? 'western';

const scriptByPicture = (matches: readonly Match[]): string | null => {
  const best = new Map<string, number>();
  for (const { print, similarity } of matches) {
    const script = scriptOf(print);
    best.set(script, Math.max(similarity, best.get(script) ?? 0));
  }
  const [first, second] = [...best].sort((a, b) => b[1] - a[1]);
  return first && first[1] - (second?.[1] ?? 0) >= SCRIPT_LEAD && first[0] !== 'western' ? first[0] : null;
};

/** Words first, because the picture alone once took an English card for a Thai one. */
const languagesOf = (matches: readonly Match[], lines: readonly string[]): readonly string[] | null => {
  const words = languageOf(lines);
  if (words && words.lead >= WORDS_LEAD) return words.codes;
  const script = scriptByPicture(matches);
  return script ? [script] : (words?.codes ?? null);
};

const share = (a: readonly string[], b: readonly string[]): boolean => a.some((value) => b.includes(value));

/** The same print in another language: same card, number and set. */
const translated = (a: Print, b: Print): boolean =>
  a.group !== null &&
  a.group === b.group &&
  shortNumber(a.number ?? '') === shortNumber(b.number ?? '') &&
  share(a.setNames, b.setNames);

/** Puts the translations of a print together, best picture first, never two prints of one language. */
const byCard = (matches: Iterable<Match>): Match[][] => {
  const cards: Match[][] = [];
  for (const match of [...matches].sort((a, b) => b.similarity - a.similarity)) {
    const card = cards.find(
      (members) =>
        members.some(({ print }) => translated(print, match.print)) &&
        !members.some(({ print }) => share(print.langs, match.print.langs)),
    );
    if (card) card.push(match);
    else cards.push([match]);
  }
  return cards;
};

/** Numbers with a total are recognisable as such, whether or not a candidate has them. */
const FULL_NUMBER = /(?<![\d/])\d{1,3}\/\d{2,3}(?![\d/])/g;

export interface Evidence {
  game: GameModule;
  matches: readonly Match[];
  /** Text read where the game prints the number. */
  lines: readonly string[];
  preferredLang: string | undefined;
  /** The same card in the given or all languages, for prints whose own picture was not among the matches. */
  sameCard(print: Print, similarity: number, langs: readonly string[] | null): Match[];
  /** All numbers of the game that have no total. */
  numbers(): readonly string[];
}

interface Candidate extends Match {
  fit: number;
  score: number;
}

/** On small or blurred numbers the reader takes an 8 for a 0 and a 1 for a 7. */
const blurred = (text: string): string => text.replaceAll('8', '0').replaceAll('7', '1');
/** Enough to put the right one of two equal pictures first, too little to be sure. */
const BLURRED_FIT = 0.4;

const fitOf = (number: string, { game: { scan }, lines }: Evidence): number =>
  scan.fitNumber(number, lines) || BLURRED_FIT * scan.fitNumber(blurred(number), lines.map(blurred));

/** Whether a number was read clearly and is not the one of the print. */
const contradicts = ({ print, fit }: Candidate, { game, lines, numbers }: Evidence): boolean => {
  const fits = (line: string): boolean => print.number !== null && game.scan.fitNumber(print.number, [line]) === 1;
  const full = lines.flatMap((line) => line.match(FULL_NUMBER) ?? []);
  if (full.length > 0) return !full.some(fits);
  const alone = print.number !== null && !print.number.includes('/');
  return alone && fit < 1 && numbers().some((number) => game.scan.fitNumber(number, lines) === 1);
};

/** Puts picture, number and language together. */
export const decide = (evidence: Evidence): Recognition => {
  const { game, matches, lines, preferredLang, sameCard } = evidence;
  if (matches.length === 0) return { certainty: 'none', lang: null, candidates: [] };
  const top = Math.max(...matches.map((match) => match.similarity));
  const langs = game.scan.readsLanguage ? languagesOf(matches, lines) : null;

  const byKey = new Map<string, Match>();
  const add = (match: Match) => {
    const known = byKey.get(match.print.key);
    if (!known || match.similarity > known.similarity) byKey.set(match.print.key, match);
  };
  matches.forEach(add);
  const groups = new Set<string>();
  for (const { print, similarity } of matches) {
    if (!print.group || groups.has(print.group) || similarity < top - WINDOW) continue;
    groups.add(print.group);
    sameCard(print, similarity, langs).forEach(add);
  }

  // One line per card, in the language that was read or, if that is unknown, in the preferred one.
  const wanted = langs ?? (preferredLang ? [preferredLang] : null);
  const candidates = byCard(byKey.values())
    .map((translations): Candidate => {
      const speaking = wanted && translations.find(({ print }) => share(print.langs, wanted));
      const { print, variantKey, similarity: own } = speaking ?? translations[0]!;
      // Far behind the same card in another language, the reference picture is a bad one.
      const best = translations[0]!.similarity;
      const similarity = own >= best - WINDOW ? own : best;
      const fit = print.number && similarity >= top - WINDOW ? fitOf(print.number, evidence) : 0;
      const foreign = !wanted || speaking ? 0 : langs ? LANGUAGE_PENALTY : FOREIGN_PENALTY;
      const score = similarity + NUMBER_BONUS * fit - foreign - (print.reprint ? REPRINT_PENALTY : 0);
      return { print, variantKey, similarity, fit, score };
    })
    .sort((a, b) => b.score - a.score);

  const [first, second] = candidates as [Candidate, Candidate | undefined];
  const lang = langs?.find((code) => first.print.langs.includes(code)) ?? null;
  const sure =
    first.similarity >= SIMILAR &&
    first.score - (second?.score ?? 0) >= LEAD &&
    (lang !== null || !game.scan.readsLanguage) &&
    !contradicts(first, evidence);
  return {
    certainty: sure ? 'sure' : 'unsure',
    lang: lang ?? (langs?.length === 1 ? langs[0]! : null),
    candidates: candidates.slice(0, MOST).map(({ print, variantKey, similarity, score, fit }) => ({
      printKey: print.key,
      variantKey,
      similarity,
      score,
      numberFits: fit > BLURRED_FIT,
    })),
  };
};
