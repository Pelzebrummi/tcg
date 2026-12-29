import type { CardFacts, SetRef } from './card.ts';

type Named = Pick<CardFacts | SetRef, 'name' | 'nameAlt'>;

const FOREIGN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

const withPrinted = (name: string, printed: string): string => (name === printed ? name : `${name} (${printed})`);

/** What a card is called in lists: its German or English name, so the same card reads the same in every language. */
export const cardName = ({ name, nameAlt }: Named): string => nameAlt?.trim() || name;

/** "Glurak ex (リザードンex)", for places with room. */
export const fullCardName = (card: Named): string => withPrinted(cardName(card), card.name);

/** The printed name of a set. Only when its script is foreign, the German or English one takes its place. */
export const setName = ({ name, nameAlt }: Named): string => (FOREIGN.test(name) && nameAlt?.trim()) || name;

export const fullSetName = (set: Named): string => withPrinted(setName(set), set.name);
