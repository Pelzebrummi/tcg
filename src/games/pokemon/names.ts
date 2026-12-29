import type { z } from 'zod';
import type { cardList, speciesFile } from './dataset.ts';
import { COMPOUND_TYPES, nameWithoutSymbols } from './energy.ts';
import { remembered } from './remembered.ts';

interface Named {
  name: string;
  subtitle?: string;
}

/** The name as the card shows it, with the smaller second name: Forschung des Professors (Professor Eich). */
export const fullName = ({ name, subtitle }: Named, lang: string): string => {
  const readable = nameWithoutSymbols(name, lang);
  return subtitle ? `${readable} (${subtitle})` : readable;
};

export interface GermanNames {
  species(dex: number, english: string): string;
  /** What German cards call a card of this English name. Null when no German card tells. */
  card(english: string): string | null;
}

/** German names seen for an English name or pattern, with the number of cards. */
class Votes {
  readonly #counts = new Map<string, Map<string, number>>();

  add(english: string, german: string): void {
    const counts = this.#counts.get(english) ?? new Map<string, number>();
    counts.set(german, (counts.get(german) ?? 0) + 1);
    this.#counts.set(english, counts);
  }

  keys(): string[] {
    return [...this.#counts.keys()];
  }

  /** The most frequent one, if at least three quarters agree. */
  winner(english: string): string | null {
    const counts = this.#counts.get(english);
    if (!counts) return null;
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    const [name, n] = [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best));
    return n / total >= 0.75 ? name : null;
  }
}

/**
 * German names for cards that were never printed in German. First the name another German card of the same English
 * name has; otherwise the pattern German cards follow for other Pokémon and types, for example "M {0}-EX" to "M-{0}-EX".
 */
export const germanNames = (
  { species }: z.infer<typeof speciesFile>,
  { cards }: z.infer<typeof cardList>,
): GermanNames => {
  const byDex = new Map(species.map((s) => [s.dex, s.names.de ?? s.name]));
  const german = new Map([...COMPOUND_TYPES, ...species.map((s): [string, string] => [s.name, s.names.de ?? s.name])]);
  const escaped = [...german.keys()]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const mention = new RegExp(`(?<!\\p{L})(?:${escaped.join('|')})(?!\\p{L})`, 'gu');
  const pattern = (english: string) => {
    const found: string[] = [];
    const text = english.replace(mention, (name) => `{${found.push(name) - 1}}`);
    return { text, found };
  };

  const exact = new Votes();
  for (const { name, subtitle, englishName, englishSubtitle, language } of cards) {
    if (language !== 'de' || !englishName) continue;
    exact.add(englishName, fullName({ name }, 'de'));
    if (englishSubtitle) {
      exact.add(fullName({ name: englishName, subtitle: englishSubtitle }, 'en'), fullName({ name, subtitle }, 'de'));
    }
  }

  const patterns = new Votes();
  for (const english of exact.keys()) {
    const { text, found } = pattern(english);
    let translated = exact.winner(english);
    if (!translated || found.length === 0) continue;
    for (const [i, name] of found.entries()) translated = translated.replace(german.get(name)!, `{${i}}`);
    if (found.every((_, i) => translated.includes(`{${i}}`))) patterns.add(text, translated);
  }

  const lookUp = (english: string): string | null => {
    const known = exact.winner(english);
    if (known) return known;
    const { text, found } = pattern(english);
    if (found.length === 0) return null;
    const form = text === '{0}' ? text : patterns.winner(text);
    return (
      form?.replace(/\{(\d)\}(s(?!\p{L}))?/gu, (_, i: string, genitive = '') => {
        const name = german.get(found[Number(i)]!)!;
        return name + (genitive && /[sßxz]$/.test(name) ? "'" : genitive);
      }) ?? null
    );
  };

  return { species: (dex, english) => byDex.get(dex) ?? english, card: remembered(lookUp) };
};
