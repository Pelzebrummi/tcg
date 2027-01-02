import type { ManualCard } from '#shared/api.ts';
import type { ProductType } from '#shared/products.ts';
import { router } from '../../app/router.ts';

/** What a product is taken for until somebody says it. */
export const ASSUMED_TYPE: ProductType = 'display';

/** What is saved about it. The form keeps the number of a card that was called a product by mistake. */
export const savedFacts = (card: ManualCard): ManualCard =>
  card.product ? { ...card, number: null, rarity: null } : card;

type KnownFacts = Partial<Pick<ManualCard, 'game' | 'name' | 'product'>>;

let known: KnownFacts = {};

/** What the search already knew when it led to the form. */
export const knownFacts = (): KnownFacts => known;

/** Opens the form for a card or a product the catalogue does not have. */
export const enterByHand = (facts: KnownFacts): void => {
  known = facts;
  router.push('/suchen/eigene');
};
