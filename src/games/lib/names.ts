import { fold } from '#shared/text.ts';

/**
 * TCGplayer puts what tells products apart in brackets behind the card name, sometimes several times:
 * "Kestrel (007) (Brawl Champ)". Brackets without a space in front belong to the name, as in "Mr.7(Moth)".
 */
export const splitAdditions = (productName: string): { name: string; additions: string[] } => {
  const m = /^(.*?)((?:\s+\([^()]*\))*)$/s.exec(productName.trim())!;
  return { name: m[1]!, additions: [...m[2]!.matchAll(/\(([^()]*)\)/g)].map((addition) => addition[1]!) };
};

/** For comparing names of two sources: without accents, case and punctuation. */
export const comparableName = (name: string): string =>
  fold(name)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
