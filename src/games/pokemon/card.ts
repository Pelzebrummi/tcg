import type { AttrValue } from '#shared/game.ts';
import type { PriceRef, PrintInput } from '../types.ts';
import type { MarketplaceCard, RawCard, RawSet, RawText } from './dataset.ts';
import type { Knowledge } from './knowledge.ts';
import { STAGES, SUBTYPES } from './labels.ts';
import type { CardLinks } from './links.ts';
import { fullName } from './names.ts';
import { corrected } from './overrides.ts';
import { estimateFromJapanese, fillFromEnglish, type Lender, lenderOf, ownPrices } from './prices.ts';
import { codeOf, isReprintSet, isSameSet, setKey } from './sets.ts';
import { pictureId, variantsOf } from './variants.ts';

/** Everything the dataset has about one card. */
export interface Source {
  set: RawSet;
  card: RawCard;
  market: MarketplaceCard | undefined;
  text: RawText | null | undefined;
}

/** What the text files know about a card and hold for all languages. */
type TextFacts = Pick<RawText, 'hp' | 'types' | 'stage' | 'subtype'>;

const ASIAN = new Set(['ko', 'zh-Hans', 'zh-Hant', 'th', 'id']);
/** Other languages borrow from these, so their cards must come first. */
const isLender = (card: RawCard): boolean => card.language === 'en' || card.language === 'ja';

/** Turns cards of the dataset into prints. Remembers the English and Japanese ones for the languages after them. */
export const createPrints = (known: Knowledge): ((source: Source) => PrintInput) => {
  const lenders = new Map<string, Lender>();
  const facts = new Map<string, TextFacts>();

  const pricesOf = ({ set, card, market }: Source, links: CardLinks | undefined): (PriceRef | null)[] => {
    const key = `${set.id}/${card.id}`;
    const western = !isLender(card) && !ASIAN.has(card.language);
    // These languages have their products from the English card, mistakes included.
    const own = ownPrices(card, corrected((western && links?.english) || key, market), known.column);
    if (isLender(card)) {
      lenders.set(key, lenderOf(card, own));
      return own;
    }
    if (western) return fillFromEnglish(card, own, lenders.get(links?.english ?? ''));
    const japanese = links?.japanese ?? '';
    return estimateFromJapanese(card, own, lenders.get(japanese), isSameSet(set, japanese), known.tierOf);
  };

  /** Cards without a recorded text take the facts from the English or Japanese card. */
  const factsOf = ({ set, card, text }: Source, links: CardLinks | undefined): TextFacts | undefined => {
    if (!text) return facts.get(links?.english ?? '') ?? facts.get(links?.japanese ?? '');
    const { hp, types, stage, subtype } = text;
    if (isLender(card)) facts.set(`${set.id}/${card.id}`, { hp, types, stage, subtype });
    return text;
  };

  const attributes = (source: Source, links: CardLinks | undefined): Record<string, AttrValue> => {
    const { card } = source;
    const { hp, types, stage, subtype } = factsOf(source, links) ?? {};
    const species = new Set((card.species ?? []).map((s) => known.names.species(s.id, s.name)));
    const kind = card.cardType === 'pokemon' ? STAGES[stage ?? ''] : SUBTYPES[subtype ?? ''];
    return {
      ...(species.size > 0 && { species: [...species] }),
      ...(types?.length && { types }),
      ...(hp && { hp }),
      ...(kind && { stage: kind }),
      ...(card.regulationMark && { regulation: card.regulationMark }),
    };
  };

  return (source) => {
    const { set, card } = source;
    const links = known.links.get(set.id)?.get(card.id);
    const tcgdex = known.tcgdex.get(set.id)?.get(card.id);
    const prices = pricesOf(source, links);
    const variants = variantsOf(card, known.labels).map((v, i) => ({ ...v, price: prices[i] ?? null }));
    const page = [...variants.filter((v) => v.isDefault), ...variants]
      .map(({ price }) => (price?.estimate ? null : price?.cardmarket?.product))
      .find((product) => product != null);
    const attrs = attributes(source, links);
    const { englishName, englishSubtitle } = card;
    const english = englishName ? fullName({ name: englishName, subtitle: englishSubtitle }, 'en') : null;
    const german =
      card.language === 'de' || !english || !englishName
        ? null
        : (links?.german ?? known.names.card(english) ?? known.names.card(englishName));
    return {
      key: setKey(`${set.id}/${card.id}`),
      setKey: setKey(set.id),
      langs: [card.language],
      name: fullName(card, card.language),
      // The printed name of a German card already is the one to list it by.
      nameAlt: card.language === 'de' ? null : (german ?? english),
      aka: [
        ...[english, german, ...((attrs.species as string[] | undefined) ?? [])],
        codeOf(set) === set.code ? null : set.code,
      ].filter((name) => name != null),
      number: card.number?.printed ?? card.number?.short ?? null,
      rarity: card.rarity ?? null,
      rarityRank: known.rankOf(card.rarity),
      category: card.cardType ?? null,
      artist: card.credit ?? null,
      image: pictureId(card.picture?.front?.image),
      attrs,
      group: links?.group ?? null,
      refs: { ...(tcgdex && { tcgdex }), ...(page && { cardmarket: page }) },
      reprint: isReprintSet(set),
      variants,
    };
  };
};
