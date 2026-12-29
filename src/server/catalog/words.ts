/** Punctuation around a word says nothing about the card. */
const EDGES = /^[\p{P}$+<=>^|~]+|[\p{P}$+<=>^|~]+$/gu;

export const trimWord = (word: string): string => word.replace(EDGES, '');

/** Runs of Latin letters, of digits, and of everything else that is neither space nor punctuation. */
const RUNS = /(\p{Script=Latin}+|\p{N}+)|[^\p{Script=Latin}\p{N}\p{P}\p{Z}\p{C}]+/gu;

/**
 * Terms by which a folded text is found with only one or two characters, too few for the trigram index.
 * Latin words and numbers count from their beginning, so "ex" finds "ジュナイパーex" but not "alexa". Scripts without
 * spaces count from every character, so "超夢" finds "火箭隊的超夢".
 */
export const shortTerms = (folded: string): Set<string> => {
  const terms = new Set<string>();
  for (const [run, latin] of folded.matchAll(RUNS)) {
    const chars = [...run];
    for (let i = 0; i < (latin ? 1 : chars.length); i++) {
      terms.add(chars[i]!);
      if (i + 1 < chars.length) terms.add(chars[i]! + chars[i + 1]!);
    }
  }
  return terms;
};

/** The terms that must all be present for a word of one or two characters. */
export const shortQuery = (word: string): string[] => [...word.matchAll(RUNS)].map(([run]) => run);
