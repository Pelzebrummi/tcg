import { createHash } from 'node:crypto';
import { addDays, type Day } from '#shared/days.ts';
import { searchWords } from '#shared/products.ts';
import { fold } from '#shared/text.ts';
import { cardmarketSealed, type SealedProduct } from '../lib/cardmarket.ts';
import { pairOffers, productVariant } from '../lib/sealed.ts';
import { type TcgGroup, type TcgItem, tcgcsvClient } from '../lib/tcgcsv.ts';
import type { CatalogWriter, PrintInput, SetInput, SourceIo } from '../types.ts';
import tableFile from './expansions.json' with { type: 'json' };
import type { Knowledge } from './knowledge.ts';
import { CARDMARKET } from './prices.ts';
import { germanProduct, shopName } from './product-names.ts';
import { setKey } from './sets.ts';

// Cardmarket lists a product once for all languages and names only the number of its expansion. Single cards have the
// same number, and the dataset links them with the cards of every language, so the cards tell which sets are meant.

/** TCGplayer's categories: Pokémon and Pokémon Japan. */
export const TCG_CATEGORIES = { western: 3, japanese: 85 } as const;

/** One row of expansions.json: where the products of an expansion belong that no card is linked with. */
interface Row {
  /** Sets of the catalogue, without "pokemon/". */
  sets?: string[];
  /** Or the name of a set that exists only for its products. */
  name?: string;
  german?: string;
  series?: string;
  released?: Day;
  langs?: string[];
}
const TABLE: Record<string, Row | undefined> = tableFile;

/** Changes with the table, so that an app update takes effect without waiting for news from the sources. */
export const EXPANSIONS = createHash('sha1').update(JSON.stringify(tableFile)).digest('hex').slice(0, 8);

const PRODUCTS = setKey('products');
const SPECIAL = 'Sonderprodukte';
/** Languages Cardmarket never mixes with others in one expansion. All others are sold as one product. */
const APART = [['ja'], ['ko'], ['zh-Hans'], ['zh-Hant'], ['id', 'th']];
const sideOf = (lang: string): number => APART.findIndex((langs) => langs.includes(lang));

/** A set with this share of the cards the best one has may be the one a product is named after. */
const RIVAL = 0.25;
/** A group of TCGplayer belongs to an expansion with this many common cards and this share of the best group's. */
const COMMON = { cards: 5, share: 0.2 };
/** Abbreviations and series that one of the shops puts before the name of a set. */
const ERAS = 'XY SM SWSH SV ME BW HGSS DP EX Base Set PL Scarlet Violet Sword Shield Sun Moon';

/** A set a product can belong to. */
interface Home {
  set: SetInput;
  /** English name. The other name of a set that has none, and null for one without a name of its own. */
  english: string | null;
  cards: number;
}

/** What is known of a set that has no cards yet. */
interface Plan {
  name: string;
  german?: string;
  /** Printed code of a Chinese set. */
  code?: string;
  series?: string | null;
  released?: Day | null;
  langs: string[];
}

interface Offer extends TcgItem {
  group: number;
}
interface Listings {
  groups: (TcgGroup & { category: number })[];
  offers: Offer[];
  /** Groups by expansion. */
  near: Map<number, TcgGroup[]>;
}

const increase = <K>(counts: Map<K, number>, key: K): void => void counts.set(key, (counts.get(key) ?? 0) + 1);
const nested = <K, L, V>(maps: Map<K, Map<L, V>>, key: K): Map<L, V> => {
  const inner = maps.get(key) ?? new Map<L, V>();
  maps.set(key, inner);
  return inner;
};

const wordsOf = (text: string): Set<string> => new Set(fold(text).split(/[^a-z0-9.]+/));
/** The set whose name has the most words in common with the product's. In doubt the first one. */
const closest = (name: string, homes: readonly Home[]): Home => {
  const words = wordsOf(name);
  const common = ({ set, english }: Home) =>
    [...wordsOf(`${english ?? ''} ${set.code ?? ''}`)].filter((word) => word && words.has(word)).length;
  return homes.reduce((best, home) => (common(home) > common(best) ? home : best));
};

/** ME07: Flowing Fists, SM - Cosmic Eclipse. */
const plainGroup = ({ name }: TcgGroup): string => name.replace(/^[^:]*: /, '').replace(/^[A-Z]+ - /, '');

/** The code of a Chinese set before the name, which TCGplayer and the other languages do not have. */
const CODE = /^(C[A-Za-z0-9.]+C): /;
/** What stands before the words for a product that every set has. */
const BEFORE =
  /^(.+?)(?: (?:ID\/TH|Indonesian(?: & Thai)?|S-Ch))?(?: (?:jumbo|sleeved|enhanced|pokémon center))*(?: booster| elite trainer box| build & battle)\b/i;
/** The name of a new set: what at least half of its products begin with. Null when they have nothing in common. */
const commonName = (names: readonly string[]): string | null => {
  const votes = new Map<string, number>();
  for (const name of names) {
    const own = BEFORE.exec(name)?.[1];
    if (own) increase(votes, own);
  }
  const [best] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [];
  return best && names.filter((name) => name.startsWith(best)).length * 2 >= names.length ? best : null;
};

/** Everything both categories sell. Null when TCGplayer cannot be reached. */
const readListings = async (io: SourceIo, offered: ReadonlyMap<number, number>): Promise<Listings | null> => {
  try {
    const groups: Listings['groups'] = [];
    for (const category of Object.values(TCG_CATEGORIES)) {
      for (const group of await tcgcsvClient(io, category).groups()) groups.push({ ...group, category });
    }
    const offers: Offer[] = [];
    const common = new Map<number, Map<TcgGroup, number>>();
    for (const [i, group] of groups.entries()) {
      io.signal.throwIfAborted();
      if (i % 10 === 0) io.progress(0.7 + (0.3 * i) / groups.length, `Produkte werden geladen: ${group.name}`);
      for (const item of await tcgcsvClient(io, group.category).items(group)) {
        const expansion = offered.get(item.id);
        if (expansion !== undefined) increase(nested(common, expansion), group);
        else if (item.hasImage && !item.attributes.has('Number') && !/^code card\b/i.test(item.name)) {
          offers.push({ ...item, group: group.id });
        }
      }
    }
    const near = new Map(
      [...common].map(([expansion, counts]) => {
        const least = Math.max(COMMON.cards, Math.max(...counts.values()) * COMMON.share);
        return [expansion, [...counts].filter(([, cards]) => cards >= least).map(([group]) => group)];
      }),
    );
    return { groups, offers, near };
  } catch (error) {
    if (io.signal.aborted) throw error;
    io.incomplete('TCGplayer war nicht erreichbar. Neue Produkte haben noch kein Bild.');
    return null;
  }
};

/** What the catalogue already has: the languages of every product, and its number at TCGplayer. */
const readBefore = (io: SourceIo) => {
  const langs = new Map<number, Set<string>>();
  const offers = new Map<number, number>();
  for (const [key, { tcgplayer }] of io.previousPrices(`${PRODUCTS}/`)) {
    const [, id, lang] = /\/(\d+)\/([^/|]+)\|/.exec(key) ?? [];
    if (!id || !lang) continue;
    langs.set(Number(id), (langs.get(Number(id)) ?? new Set()).add(lang));
    if (tcgplayer) offers.set(Number(id), tcgplayer.product);
  }
  return { langs, offers };
};

export interface Products {
  /** Learns from a card where the products of its expansion belong. */
  see(set: SetInput, english: string, print: PrintInput): void;
  /** Writes all products. Comes after the last card. */
  write(out: CatalogWriter): Promise<void>;
}

/** Sealed products from Cardmarket's list, with pictures from TCGplayer. */
export const createProducts = async (io: SourceIo, known: Knowledge): Promise<Products> => {
  const sealed = await cardmarketSealed(io, CARDMARKET.game);
  const homes = new Map<string, Home>();
  /** How many cards of an expansion are in which set. */
  const shares = new Map<number, Map<Home, number>>();
  /** The expansion of a card by its number at TCGplayer. */
  const offered = new Map<number, number>();

  const see: Products['see'] = (set, english, { variants }) => {
    const home = homes.get(set.key) ?? { set, english, cards: 0 };
    homes.set(set.key, home);
    home.cards++;
    const expansions = new Set<number>();
    for (const { price } of variants) {
      const expansion = price?.estimate ? undefined : known.expansions.get(price?.cardmarket?.product ?? 0);
      if (expansion === undefined) continue;
      expansions.add(expansion);
      if (price?.tcgplayer) offered.set(price.tcgplayer.product, expansion);
    }
    for (const expansion of expansions) increase(nested(shares, expansion), home);
  };

  /** The sets with cards of an expansion by language, the one with the most cards first. */
  const withCards = (expansion: number): Map<string, Home[]> =>
    new Map(
      [...Map.groupBy(shares.get(expansion) ?? [], ([{ set }]) => set.lang)].map(([lang, rows]) => {
        const sorted = rows.sort((a, b) => b[1] - a[1]);
        return [lang, sorted.filter(([, cards]) => cards >= sorted[0]![1] * RIVAL).map(([home]) => home)];
      }),
    );

  const newest = (lang: string): Home[] =>
    [...homes.values()]
      .filter(({ set }) => set.lang === lang && set.released)
      .sort((a, b) => b.set.released!.localeCompare(a.set.released!) || b.cards - a.cards);
  /** Whether a set is not older than a year, counted from the newest one. */
  const isRecent = ({ released, lang }: SetInput): boolean => {
    const last = newest(lang)[0]?.set.released;
    return Boolean(released && last && released >= addDays(last, -365));
  };

  /** The languages of the largest English set of the last year. Small ones may be in English only. */
  const westernLangs = (): string[] => {
    const [largest] = newest('en')
      .filter(({ set }) => isRecent(set))
      .sort((a, b) => b.cards - a.cards);
    const [best] = [...shares]
      .map(([expansion, counts]) => ({ expansion, cards: counts.get(largest!) ?? 0 }))
      .sort((a, b) => b.cards - a.cards);
    return best?.cards ? [...withCards(best.expansion).keys()] : ['en'];
  };

  /** What the names of the products and TCGplayer tell about an expansion nobody has put into the table. */
  const guess = (products: readonly SealedProduct[], listings: Listings | null): Plan => {
    const code = products.map(({ name }) => CODE.exec(name)?.[1]).find((found) => found);
    const names = products.map(({ name }) => name.replace(CODE, ''));
    const name = commonName(names);
    const isCalled = (other: string | null) => name !== null && fold(other ?? '') === fold(name);
    const named = listings?.groups.filter((group) => isCalled(plainGroup(group))) ?? [];
    // TCGplayer has every new set of both languages. Without it a set of this name in the catalogue has to do.
    const western = named.length
      ? named.some(({ category }) => category === TCG_CATEGORIES.western)
      : !newest('ja').some(({ english }) => isCalled(english)) || newest('en').some(({ english }) => isCalled(english));
    const langs = code
      ? ['zh-Hans']
      : names.some((one) => /\bID\/TH\b|\bIndonesian\b/.test(one))
        ? ['id', 'th']
        : western
          ? westernLangs()
          : ['ja'];
    const lang = langs.includes('en') ? 'en' : langs[0]!;
    return {
      name: name ?? SPECIAL,
      code,
      series: newest(lang)[0]?.set.series,
      released: named[0]?.released,
      langs,
    };
  };

  const write: Products['write'] = async (out) => {
    const listings = await readListings(io, offered);
    const before = readBefore(io);
    const written = new Set(homes.keys());
    const nameOf = ({ set, english }: Home) => `${set.lang} ${fold(english ?? '')}`;
    const byName = new Map([...homes.values()].map((home) => [nameOf(home), home]));
    const byCode = new Map([...homes.values()].map((home) => [`${home.set.lang} ${home.set.code}`, home]));

    const ownKey = (lang: string, name: string, series: string | null | undefined): string => {
      const words = fold(`${name} ${series ?? ''}`).match(/[a-z0-9]+/g) ?? [];
      return `${PRODUCTS}/${words.join('-')}/${lang}`;
    };
    /** The set a plan means, which may already be there without links to Cardmarket. */
    const homeOf = (lang: string, { name, german, code, series, released }: Plan): Home => {
      const existing = (code && byCode.get(`${lang} ${code}`)) || byName.get(`${lang} ${fold(name)}`);
      if (existing) return existing;
      const key = ownKey(lang, name, series);
      const own = lang === 'de' ? (german ?? name) : name;
      const nameAlt = [name, german].find((other) => other && other !== own) ?? null;
      const home: Home = homes.get(key) ?? {
        set: { key, lang, name: own, nameAlt, code, series, released },
        english: name === SPECIAL ? null : name,
        cards: 0,
      };
      homes.set(key, home);
      return home;
    };

    const placesOf = (expansion: number, products: readonly SealedProduct[]): Map<string, Home[]> => {
      const places = withCards(expansion);
      const row = TABLE[expansion];
      if (places.size === 0) {
        const sets = row?.sets?.flatMap((id) => homes.get(setKey(id)) ?? []) ?? [];
        for (const [lang, found] of Map.groupBy(sets, ({ set }) => set.lang)) places.set(lang, found);
      }
      let plan: Plan;
      const [first] = places.get('en') ?? [...places.values()][0] ?? [];
      if (first) {
        // A language whose set is not there yet keeps its products, because somebody may have them by now.
        const langs = new Set(products.flatMap(({ id }) => [...(before.langs.get(id) ?? [])]));
        const { name, series, released } = first.set;
        plan = {
          name: first.english ?? name,
          german: row?.german,
          series,
          released,
          langs: [...langs].filter((lang) => sideOf(lang) === sideOf(first.set.lang)),
        };
      } else if (row?.name && row.langs) plan = { ...row, name: row.name, langs: row.langs };
      else plan = guess(products, listings);
      for (const lang of plan.langs) if (!places.has(lang)) places.set(lang, [homeOf(lang, plan)]);
      return places;
    };

    const byExpansion = new Map(
      [...Map.groupBy(sealed, ({ expansion }) => expansion)].map(([expansion, products]) => [
        expansion,
        { products, places: placesOf(expansion, products) },
      ]),
    );

    const offers = new Map(before.offers);
    if (listings) {
      offers.clear();
      const byGroup = Map.groupBy(listings.offers, ({ group }) => group);
      for (const [expansion, { products, places }] of byExpansion) {
        const groups = listings.near.get(expansion) ?? [];
        const names = [...places.values()].flat().flatMap(({ english }) => english ?? []);
        const near = groups.flatMap(({ id }) => byGroup.get(id) ?? []);
        for (const [id, offer] of pairOffers(products, near, [ERAS, ...names, ...groups.map(plainGroup)])) {
          offers.set(id, offer.id);
        }
      }
      const taken = new Set(offers.values());
      const open = sealed.filter(({ id }) => !offers.has(id));
      const free = listings.offers.filter(({ id }) => !taken.has(id));
      for (const [id, offer] of pairOffers(open, free, [])) offers.set(id, offer.id);
    }

    const inGerman = new Map(
      [...homes.values()].flatMap(({ set, english }): [string, string][] =>
        set.lang === 'de' && english ? [[fold(shopName(english)), set.name]] : [],
      ),
    );
    const seen = new Set<Home>();
    for (const { products, places } of byExpansion.values()) {
      for (const { id, name, type } of products) {
        const offer = offers.get(id);
        const own = new Map([...places].map(([lang, sets]) => [lang, closest(name, sets)]));
        const english = (own.get('en') ?? [...own.values()][0])?.english ?? null;
        const translated = germanProduct(name, english, own.get('de')?.set.name ?? null, known.names, inGerman);
        const german = translated.isWhole ? translated.name : null;
        for (const [lang, home] of own) {
          const { set } = home;
          const key = `${PRODUCTS}/${id}/${lang}`;
          if (!written.has(set.key)) out.set(set);
          written.add(set.key);
          // Before its cards came it may have had a set for its products only. Whoever saved a report about that keeps it.
          if (home.cards > 0 && !seen.has(home) && isRecent(set)) {
            out.moved(`${ownKey(lang, home.english ?? set.name, set.series)}/${id}`, key);
          }
          seen.add(home);
          const shown = lang === 'de' ? (german ?? name) : name;
          out.print({
            key,
            setKey: set.key,
            product: type,
            langs: [lang],
            name: shown,
            nameAlt: lang !== 'de' && german !== name ? german : null,
            aka: [name, translated.name, ...searchWords(type)],
            image: offer ? String(offer) : null,
            group: `product-${id}`,
            refs: { cardmarket: id, ...(offer && { tcgplayer: offer }) },
            variants: [
              productVariant(type, {
                cardmarket: { product: id, alt: false },
                ...(offer && { tcgplayer: { product: offer, sub: 'Normal' } }),
              }),
            ],
          });
        }
      }
    }
  };

  return { see, write };
};
