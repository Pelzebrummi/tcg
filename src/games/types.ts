import type { CardText } from '#shared/card.ts';
import type { Day } from '#shared/days.ts';
import type { AttrValue, GameMeta } from '#shared/game.ts';
import type { ProductType } from '#shared/products.ts';

/**
 * One trading card game. A new game is a new folder in src/games with a module like this one,
 * plus one line in src/games/index.ts. See docs/neues-tcg.md.
 */
export interface GameModule {
  meta: GameMeta;
  catalog: CatalogSource;
  prices: PriceConfig;
  scan: ScanConfig;
  /**
   * Where the server fetches a picture: an address with http:, https: or data:. `ref` is what the importer stored as
   * `image`. Null when unavailable.
   */
  imageUrl(ref: string, width: ImageWidth): string | null;
  /** Links shown on the card, for example to the product page. */
  cardLinks(print: {
    key: string;
    name: string;
    refs: Record<string, string | number>;
  }): { label: string; url: string }[];
}

export type ImageWidth = 240 | 480 | 960;

// ---- Catalogue -----------------------------------------------------------------------------------------------------

export interface CatalogSource {
  /**
   * Raise it when this module makes something else of the same source, so that installed apps import again right after
   * the update. Files with own corrections belong to it, for example as a checksum.
   */
  revision: number | string;
  /** An import with fewer cards is broken and gets refused. Products do not count. */
  minPrints: number;
  /** Cheap request that changes whenever the source has something new. */
  version(io: SourceIo): Promise<string>;
  /** Writes the complete catalogue. Runs in its own process and in one transaction. */
  load(io: SourceIo, out: CatalogWriter): Promise<void>;
}

/** The only way for a module to reach the outside world. Sends the app's own user agent and nothing personal. */
export interface SourceIo {
  signal: AbortSignal;
  text(url: string): Promise<string>;
  /** `changed`: when the source last changed this file, if it says so. An older copy is then enough. */
  json<T>(url: string, changed?: Date | null): Promise<T>;
  /**
   * Downloads to a folder of this game, resumes interrupted downloads, checks the checksum and returns the full path.
   * The files survive restarts and may be deleted at any time.
   */
  download(url: string, name: string, check?: { sha256: string }): Promise<string>;
  /** Shown to the user, German. `part` runs from 0 to 1. */
  progress(part: number, message: string): void;
  /** Collected and shown on the status page, German. For problems the owner should know. */
  note(message: string): void;
  /** The same for something that could not be fetched. The catalogue is good enough, but is made again the next day. */
  incomplete(message: string): void;
  /**
   * Price references of the current catalogue, keyed by print key and variant key. With `under` only those whose key
   * begins with it.
   */
  previousPrices(under?: string): Map<string, PriceRef>;
}

export interface CatalogWriter {
  /** A set must be written before its prints. */
  set(set: SetInput): void;
  print(print: PrintInput): void;
  /** Printed text of a whole set, by print key. */
  text(setKey: string, cards: Record<string, CardText>): void;
  /** Keys the source has retired. Entries under the old key move to the new one. */
  moved(oldKey: string, newKey: string): void;
}

export interface SetInput {
  key: string;
  lang: string;
  name: string;
  nameAlt?: string | null;
  code?: string | null;
  series?: string | null;
  released?: Day | null;
}

/** A card of a set, or a sealed product that belongs to it. */
export interface PrintInput {
  /** `<game>/<path of the set>/<card>`. Must never change for a printed card, because the collection refers to it. */
  key: string;
  setKey: string;
  /** Kind of a sealed product such as a booster box. Left out for a card. A product has neither number nor rarity. */
  product?: ProductType | null;
  /** All languages this print exists in. The first one is its main language. */
  langs: string[];
  name: string;
  nameAlt?: string | null;
  /** Further names to find it by, for example the English one. */
  aka?: string[];
  number?: string | null;
  rarity?: string | null;
  rarityRank?: number;
  category?: string | null;
  artist?: string | null;
  /**
   * Name of the picture: letters, digits, - and _, at most 100. No other game may use it, because the recognition knows
   * a picture by its name alone. The same goes for `image` and `foil.mask` of a variant.
   */
  image?: string | null;
  attrs?: Record<string, AttrValue>;
  /** Equal for the same card in other languages and print runs. */
  group?: string | null;
  /** Ids at other sources. */
  refs?: Record<string, string | number>;
  /** World Championship reprints and the like: lose against the original when the picture fits both. */
  reprint?: boolean;
  variants: VariantInput[];
}

export interface VariantInput {
  key: string;
  /** German, for example 1. Edition Holo. */
  label: string;
  /** What reports filter and group by, here Holo and 1. Edition. German as well, because it is shown as it is. */
  finish?: string | null;
  edition?: string | null;
  stamp?: string | null;
  tell?: string | null;
  image?: string | null;
  foil?: { effect: string; mask: string | null } | null;
  isDefault?: boolean;
  price?: PriceRef | null;
}

// ---- Prices --------------------------------------------------------------------------------------------------------

/** Which published price belongs to a variant. */
export interface PriceRef {
  /** `alt` selects the second column set of the price file, for example reverse holo for Pokémon. */
  cardmarket?: { product: number; alt: boolean };
  tcgplayer?: { product: number; sub: string };
  /** The product is another language's, so the value is an estimate. */
  estimate?: boolean;
}

export interface PriceConfig {
  /** Number of the public price file and the suffix of its second column set. */
  cardmarket: { game: number; alt: '-holo' | '-foil' } | null;
  /** Categories at tcgcsv.com. `always`: load completely every day; `missing`: only for owned cards without a Cardmarket price. */
  tcgplayer: { categories: number[]; load: 'always' | 'missing' } | null;
}

// ---- Scan ----------------------------------------------------------------------------------------------------------

export interface ScanConfig {
  /** Where the collector number is printed, relative to the card: 0 to 1, a little outside is allowed. */
  region: { x0: number; x1: number; y0: number; y1: number; width: number; turn: number };
  /** How well the number of a print fits the lines that were read: 1 exactly, 0 not at all. */
  fitNumber(number: string, lines: readonly string[]): number;
  /** Whether the printed text tells the language apart. If not, the user's preferred language is suggested. */
  readsLanguage: boolean;
}
