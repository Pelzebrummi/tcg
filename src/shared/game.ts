/** What the app knows about a trading card game. Everything on screen that differs between games comes from here. */
export interface GameMeta {
  id: string;
  name: string;
  languages: LanguageMeta[];
  /** Game-specific properties that can be filtered, sorted and grouped by. */
  facets: FacetMeta[];
  /** Kind of card, for example { pokemon: 'Pokémon', trainer: 'Trainer' }. */
  categories: Record<string, string>;
  /** Shown where the data comes from, with links. */
  attribution: { label: string; url: string }[];
  /** Every address the server asks for this game, and for what. The owner reads it, so none may be missing. */
  requests: { host: string; about: string }[];
  /** Legal notice, for example that this is an unofficial app. */
  notice: string;
}

export interface LanguageMeta {
  /** BCP 47, for example de, ja, zh-Hant. */
  code: string;
  /** German name, for example Japanisch. */
  name: string;
  /** Badge text, for example JP. */
  short: string;
}

export type AttrValue = string | number | boolean | string[];

export interface FacetMeta {
  /** Key in CardFacts.attrs. */
  id: string;
  label: string;
  /** option: one value, options: several values, number: range, flag: yes or no. */
  kind: 'option' | 'options' | 'number' | 'flag';
  /** German labels for stored values. A value without an entry is shown as stored. */
  values?: Record<string, string>;
}
