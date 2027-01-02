import { createHash } from 'node:crypto';
import { priceKey } from '#server/db/catalog-writer.ts';
import { cardsText } from '#shared/counts.ts';
import { fold, numberSort } from '#shared/text.ts';
import { type CmProduct, cardmarketSealed, cardmarketSingles, inSecondColumn } from '../lib/cardmarket.ts';
import { knownPairs, type PairResult, pairByRank, type RankedPrint } from '../lib/pairing.ts';
import { type TcgGroup, type TcgProduct, tcgcsvClient } from '../lib/tcgcsv.ts';
import type { CatalogSource, CatalogWriter, PriceRef, SetInput, SourceIo, VariantInput } from '../types.ts';
import { attributesOf, type CardName, finishOf, RARITIES, readName, readNumber } from './card.ts';
import overrideFile from './overrides.json' with { type: 'json' };
import { type Home, type Offer, writeProducts } from './products.ts';
import setFile from './sets.json' with { type: 'json' };
import { cardText, keywordsOf } from './text.ts';

export const TCG_CATEGORY = 92;
export const CARDMARKET = { game: 23, alt: '-foil' } as const;

/** One row of sets.json: a printed set in one print run. */
interface SetRow {
  code: string;
  run: string;
  name: string;
  series: string;
  langs: string[];
  /** Where TCGplayer lists the cards, optionally only a range of numbers. */
  groups: { id: number; from?: string; to?: string }[];
  /** Number of the set at Cardmarket. */
  expansion: number;
  /** Numbers run from 001 to this one without a gap, although TCGplayer does not list every card. */
  cards?: number;
  /** Cardmarket did not create the products in the order of the numbers. Only overrides.json assigns them. */
  byHand?: boolean;
}

const SETS: readonly SetRow[] = setFile.sets;
const RUNS: Record<string, string> = { beta: 'Beta', retail: 'Retail', promo: 'Promo' };

const CORRECTIONS: Record<string, { set: Record<string, string | undefined> } | undefined> = overrideFile.products;
const HAND_PAIRS: Record<string, { print: string | null } | undefined> = overrideFile.pairs;

/**
 * The only variant of a print. The key does not name the finish, because for some cards that is only a guess until
 * somebody sells one, and the collection refers to this key.
 */
const VARIANT = 'standard';

/** Stamps whose wording needs translating or whose place on the card is known. */
const STAMPS: Record<string, { label?: string; tell?: string } | undefined> = {
  'Brawl Champ': { tell: 'Aufdruck „Brawl Champ“ oben rechts' },
  'Showdown Champ': { tell: 'Aufdruck „Showdown Champ“ oben rechts' },
  'Open Regional': { tell: 'Aufdruck „Edgerunner Open Regional“ oben rechts' },
  'Top 4': { tell: 'Kein Aufdruck, nur an der Kartennummer zu erkennen' },
  Serialized: { label: 'Nummeriert', tell: 'Fortlaufende Nummer auf der Karte' },
};

interface Card {
  product: TcgProduct;
  group: TcgGroup;
  name: CardName;
  number: ReturnType<typeof readNumber>;
}
/** A card whose place in the curated table is known. */
interface PlacedCard extends Card {
  key: string;
  set: SetRow;
  number: NonNullable<Card['number']>;
}

const setKey = (set: SetRow): string => `cyberpunk/${set.code}/${set.run}`;
const groupKey = (group: TcgGroup): string => `cyberpunk/group-${group.id}`;
/** Key of a card that has no place yet. It uses TCGplayer's product, because numbers can be wrong or missing. */
const looseKey = ({ group, product }: Card): string => `${groupKey(group)}/${product.id}`;

const spelled = (name: string): string =>
  Object.entries(overrideFile.spelling).reduce((text, [wrong, right]) => text.replaceAll(wrong, right), name);

const corrected = (product: TcgProduct): TcgProduct => ({
  ...product,
  name: spelled(product.name),
  attributes: new Map([
    ...product.attributes,
    ...Object.entries(CORRECTIONS[product.id]?.set ?? {}).filter((entry): entry is [string, string] => !!entry[1]),
  ]),
});

/** Everything TCGplayer sells: the cards, and what has no number because it is sealed. */
const readListings = async (io: SourceIo): Promise<{ cards: Card[]; offers: Offer[] }> => {
  const client = tcgcsvClient(io, TCG_CATEGORY);
  const groups = await client.groups();
  const cards: Card[] = [];
  const offers: Offer[] = [];
  for (const [i, group] of groups.entries()) {
    io.progress(i / (groups.length + 1), `Karten werden geladen: ${group.name}`);
    for (const listed of await client.products(group.id)) {
      const { attributes } = listed;
      if (!attributes.has('Number')) {
        // With a rarity or a type it is a card that has been announced, and comes with its number.
        if (!attributes.has('Rarity') && !attributes.has('CardType')) offers.push({ ...listed, group: group.id });
        continue;
      }
      const product = corrected(listed);
      cards.push({
        product,
        group,
        name: readName(product.name),
        number: readNumber(product.attributes.get('Number')),
      });
    }
  }
  return { cards, offers };
};

const inRange = (number: string, { from, to }: SetRow['groups'][number]): boolean =>
  numberSort(number) >= numberSort(from ?? '001') && numberSort(number) <= numberSort(to ?? '999z');

/**
 * Sorts the cards into the sets of the table. Two cards that claim the same number are a mistake of the source: the one
 * that already has the key in the current catalogue keeps it, otherwise neither gets it.
 */
const place = (all: readonly Card[], previous: ReadonlyMap<string, PriceRef>) => {
  const placed: PlacedCard[] = [];
  const loose: Card[] = [];
  const claims: PlacedCard[] = [];
  for (const card of all) {
    const { group, number } = card;
    const set =
      number && SETS.find((row) => row.groups.some((part) => part.id === group.id && inRange(number.card, part)));
    if (set) claims.push({ ...card, number, set, key: `${setKey(set)}/${number.card}` });
    else loose.push(card);
  }
  for (const [key, rivals] of Map.groupBy(claims, (claim) => claim.key)) {
    const before = previous.get(priceKey(key, VARIANT))?.tcgplayer?.product;
    const owner = rivals.length === 1 ? rivals[0] : rivals.find(({ product }) => product.id === before);
    if (owner) placed.push(owner);
    loose.push(...rivals.filter((rival) => rival !== owner));
  }
  return { placed, loose };
};

/** Pairs of the current catalogue, overruled by those checked by hand. */
const settledPairs = (io: SourceIo): Map<string, number> => {
  const known = knownPairs(io);
  for (const [id, product] of known) if (HAND_PAIRS[product]) known.delete(id);
  for (const [product, pair] of Object.entries(HAND_PAIRS)) {
    if (pair?.print) known.set(priceKey(pair.print, VARIANT), Number(product));
  }
  return known;
};

const pairSet = (
  set: SetRow,
  own: readonly PlacedCard[],
  products: readonly CmProduct[],
  known: ReadonlyMap<string, number>,
): PairResult => {
  const prints = own.map(
    ({ key, name, number, product }): RankedPrint => ({
      id: priceKey(key, VARIANT),
      number: number.printed,
      name: name.name,
      rarityRank: RARITIES[product.attributes.get('Rarity') ?? '']?.rank ?? 0,
      usd: finishOf(product).usd,
    }),
  );
  if (set.byHand) {
    const chosen = new Set(prints.map((print) => known.get(print.id)));
    const rest = products.filter((product) => !chosen.has(product.id));
    const list = rest.map((product) => `„${product.name}“ (Cardmarket ${product.id})`).join(', ');
    return {
      pairs: pairByRank(
        prints.filter((print) => known.has(print.id)),
        products.filter((product) => chosen.has(product.id)),
        known,
      ).pairs,
      problem: list ? `Noch von Hand zuzuordnen: ${list}.` : null,
    };
  }
  const listed = new Set(own.map(({ number }) => number.card));
  const missing = Array.from({ length: set.cards ?? 0 }, (_, i) => String(i + 1).padStart(3, '0'))
    .filter((number) => !listed.has(number))
    .map((number): RankedPrint => ({ id: number, number, name: null, rarityRank: 0, usd: null }));
  return pairByRank(
    [...prints, ...missing].sort((a, b) => numberSort(a.number) - numberSort(b.number)),
    products,
    known,
  );
};

const variantOf = ({ product, name, number }: Card, price: PriceRef | null): VariantInput => {
  const finish = finishOf(product).foil ? 'Foil' : 'Normal';
  const stamps = name.stamps.map((stamp) => STAMPS[stamp]?.label ?? stamp);
  const tells = [
    ...(number?.printed.startsWith('β') ? ['β vor der Kartennummer unten links'] : []),
    ...name.stamps.flatMap((stamp) => STAMPS[stamp]?.tell ?? []),
  ];
  return {
    key: VARIANT,
    label: [finish, ...stamps].join(' · '),
    finish,
    stamp: stamps.join(', ') || null,
    tell: tells.join('. ') || null,
    price,
  };
};

interface Entry {
  key: string;
  card: Card;
  price: PriceRef | null;
}

const writeSet = (out: CatalogWriter, set: SetInput, langs: string[], run: string | null, entries: Entry[]) => {
  out.set(set);
  for (const { key, card, price } of entries) {
    const { product, name, number } = card;
    const rarity = product.attributes.get('Rarity') ?? null;
    const keywords = keywordsOf(product);
    out.print({
      key,
      setKey: set.key,
      langs,
      name: name.name,
      aka: name.parts,
      number: number?.printed ?? product.attributes.get('Number') ?? null,
      rarity: rarity && (RARITIES[rarity]?.name ?? rarity),
      rarityRank: rarity ? (RARITIES[rarity]?.rank ?? 0) : 0,
      category: product.attributes.get('CardType')?.toLowerCase() ?? null,
      image: product.hasImage ? String(product.id) : null,
      attrs: { ...attributesOf(product), ...(run && { run }), ...(keywords.length > 0 && { keywords }) },
      group: `cyberpunk/${fold(name.name)}`,
      refs: { tcgplayer: product.id, ...(price?.cardmarket && { cardmarket: price.cardmarket.product }) },
      variants: [variantOf(card, price)],
    });
  }
  out.text(set.key, Object.fromEntries(entries.map(({ key, card }) => [key, cardText(card.product)])));
};

const load: CatalogSource['load'] = async (io, out) => {
  const { cards: all, offers } = await readListings(io);
  io.progress(0.95, 'Preise werden zugeordnet');
  const sealed = await cardmarketSealed(io, CARDMARKET.game);
  const market = (await cardmarketSingles(io, CARDMARKET)).map((product) => ({
    ...product,
    name: spelled(product.name),
  }));
  const { placed, loose } = place(all, io.previousPrices());
  const known = settledPairs(io);
  // Products that belong to no card of the catalogue would only disturb the count.
  const offered = market.filter((product) => HAND_PAIRS[product.id]?.print !== null);
  const expansions = Map.groupBy(offered, (product) => product.expansion);
  /** Every set of the table and every group beside it, for the products. */
  const homes: Home[] = [];

  for (const set of SETS) {
    const own = placed
      .filter((card) => card.set === set)
      .sort((a, b) => numberSort(a.number.card) - numberSort(b.number.card));
    const { code, series, name, langs } = set;
    const run = RUNS[set.run] ?? set.run;
    // A set of several groups came out with its first card.
    const released = own[0]?.group.released ?? null;
    const input = { key: setKey(set), lang: langs[0]!, name, code: code.split('-')[0], series, released };
    const groups = set.groups.map(({ id }) => id);
    homes.push({ set: input, langs, run, expansion: set.expansion, groups, written: own.length > 0 });
    if (own.length === 0) continue;
    const products = expansions.get(set.expansion) ?? [];
    const { pairs, problem } = pairSet(set, own, products, known);
    const entries = own.map((card): Entry => {
      const { foil, sub } = finishOf(card.product);
      const product = products.find(({ id }) => id === pairs.get(priceKey(card.key, VARIANT)));
      return {
        key: card.key,
        card,
        price: {
          ...(product && { cardmarket: { product: product.id, alt: inSecondColumn(product, foil) } }),
          tcgplayer: { product: card.product.id, sub },
        },
      };
    });
    writeSet(out, input, langs, run, entries);
    // Cards that were imported before their group was in the table keep their place in the collection.
    for (const card of own) out.moved(looseKey(card), card.key);
    if (problem) {
      const unpriced = entries.filter((entry) => !entry.price?.cardmarket).length;
      const effect = unpriced > 0 && !set.byHand ? `${cardsText(unpriced)} ohne Preis von Cardmarket. ` : '';
      io.note(`${name}: ${effect}${problem}`);
    }
  }

  for (const [group, own] of Map.groupBy(loose, (card) => card.group)) {
    const input = { key: groupKey(group), lang: 'en', name: group.name, code: group.code, released: group.released };
    const langs = ['en'];
    homes.push({ set: input, langs, run: null, expansion: null, groups: [group.id], written: true });
    writeSet(
      out,
      input,
      langs,
      null,
      own.map((card) => ({ key: looseKey(card), card, price: null })),
    );
    io.note(
      `TCGplayer-Gruppe „${group.name}“ (${group.id}): ${cardsText(own.length)} noch keinem Set zugeordnet und deshalb ohne Preis, zum Beispiel „${own[0]!.name.name}“.`,
    );
  }

  writeProducts(out, homes, sealed, offers);

  const familiar = new Set([...SETS.map((set) => String(set.expansion)), ...Object.keys(setFile.withoutCatalogue)]);
  for (const [expansion, products] of expansions) {
    if (familiar.has(String(expansion))) continue;
    io.note(
      `Cardmarket-Edition ${expansion} ist noch unbekannt: ${cardsText(products.length)} ohne Zuordnung, zum Beispiel „${products[0]!.name}“.`,
    );
  }
  const rarities = Map.groupBy(all, ({ product }) => product.attributes.get('Rarity') ?? '');
  for (const [rarity, [first]] of rarities) {
    if (rarity && !RARITIES[rarity])
      io.note(`Unbekannte Seltenheit „${rarity}“, zum Beispiel bei „${first!.name.name}“.`);
  }
};

/** Changes with the curated tables, so that an app update takes effect without waiting for news from the source. */
const TABLES = createHash('sha1')
  .update(JSON.stringify([setFile, overrideFile]))
  .digest('hex')
  .slice(0, 8);

export const catalog: CatalogSource = {
  revision: `3 ${TABLES}`,
  minPrints: 500,
  version: (io) => tcgcsvClient(io, TCG_CATEGORY).version(),
  load,
};
