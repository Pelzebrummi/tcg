import type { Day } from '#shared/days.ts';
import type { SetInput } from '../types.ts';
import type { RawSet } from './dataset.ts';

/** Asian catalogues divide the early years differently. These are the western eras of the same time. */
const SAME_ERA: Record<string, string> = {
  'original-era': 'original-series',
  'neo-era': 'neo-series',
  'e-card-era': 'e-card-series',
  'advanced-generation': 'ex-ruby-sapphire',
  'pcg-era': 'ex-ruby-sapphire',
  legend: 'heartgold-soulsilver',
};

export interface GermanSets {
  /** Name of a German set by its id. */
  names: Map<string, string>;
  /** Name of a German era by the last part of its id. */
  eras: Map<string, string>;
}

export const setKey = (id: string): string => `pokemon/${id}`;

/** The dataset knows some dates only to the month or year. Those count as the first day. */
const day = (date: string | undefined): Day | null => {
  const [, year, month = '01', dayOfMonth = '01'] = /^(\d{4})(?:-(\d\d))?(?:-(\d\d))?$/.exec(date ?? '') ?? [];
  return year ? `${year}-${month}-${dayOfMonth}` : null;
};

const equivalent = (set: RawSet, catalog: string): string | undefined =>
  set.links?.find((link) => link.relation === 'equivalent' && link.id.startsWith(`${catalog}/`))?.id;

/** Whether the set is the one of this card in another language. Promo sets differ too much for that. */
export const isSameSet = (set: RawSet, card: string): boolean => {
  const [catalog = '', id = ''] = card.split('/');
  return set.type !== 'promo' && equivalent(set, catalog) === `${catalog}/${id}`;
};

/** What the card has at the bottom, without the language: "SVP DE", where the source says PR-SV. */
export const codeOf = (set: RawSet): string | null =>
  /^(\S+) \S+$/.exec(set.printedCode ?? '')?.[1] ?? set.code ?? set.printedCode ?? null;

export const setInput = (set: RawSet, german: GermanSets): SetInput => {
  const slug = set.era?.id.split('/').at(-1) ?? '';
  const germanSet = equivalent(set, 'german');
  return {
    key: setKey(set.id),
    lang: set.language,
    name: set.name,
    nameAlt: (germanSet && german.names.get(germanSet)) ?? set.englishName ?? null,
    code: codeOf(set),
    series: german.eras.get(SAME_ERA[slug] ?? slug) ?? set.era?.englishName ?? set.era?.name ?? null,
    released: day(set.released?.date),
    total: set.printedTotal ?? null,
  };
};

/** World Championship decks repeat cards of other sets with another border and back. */
export const isReprintSet = (set: RawSet): boolean => /-world-championships-deck-/.test(set.id);
