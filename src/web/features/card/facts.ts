import type { PrintDetail } from '#shared/card.ts';
import { formatDay } from '#shared/days.ts';
import type { AttrValue, FacetMeta, GameMeta } from '#shared/game.ts';
import type { Fact } from './Facts.tsx';

const count = new Intl.NumberFormat('de-DE');

const written = ({ values }: FacetMeta, stored: AttrValue): string => {
  if (typeof stored === 'boolean') return stored ? 'ja' : 'nein';
  if (typeof stored === 'number') return count.format(stored);
  return [stored]
    .flat()
    .map((value) => values?.[value] ?? value)
    .join(', ');
};

/** What is printed on a card besides its text, and what the catalogue knows about it. Every property once. */
export const cardFacts = (print: PrintDetail, game: GameMeta): Fact[] => {
  const printed = print.text?.facts ?? [];
  const category = print.category && (game.categories[print.category] ?? print.category);
  const facts: Fact[] = [
    { label: 'Kartenart', value: printed.some(({ value }) => value === category) ? null : category },
    ...printed,
    ...game.facets.flatMap((facet) => {
      const stored = print.attrs[facet.id];
      return stored === undefined ? [] : [{ label: facet.label, value: written(facet, stored) }];
    }),
    { label: 'Illustration', value: print.artist },
    { label: 'Erschienen', value: print.set.released && formatDay(print.set.released) },
  ];
  const seen = new Set<string>();
  return facts.filter(({ label, value }) => value && !seen.has(label) && seen.add(label));
};
