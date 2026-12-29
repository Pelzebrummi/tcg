import type { ManualCard } from '#shared/api.ts';
import { router } from '../../app/router.ts';

type KnownFacts = Partial<Pick<ManualCard, 'game' | 'name'>>;

let known: KnownFacts = {};

/** What the search already knew about the card when it led to the form. */
export const knownFacts = (): KnownFacts => known;

/** Opens the form for a card the catalogue does not have. */
export const enterByHand = (facts: KnownFacts): void => {
  known = facts;
  router.push('/suchen/eigene');
};
