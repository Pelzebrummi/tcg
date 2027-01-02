import type { CollectionRow, PrintDetail } from '#shared/card.ts';
import { CONDITION_NAMES } from '#shared/conditions.ts';
import { formatCount } from '#shared/counts.ts';
import { dayOf, formatDay } from '#shared/days.ts';
import type { AttrValue, FacetMeta, GameMeta } from '#shared/game.ts';
import { formatMoney } from '#shared/money.ts';
import { PRODUCT_NAMES } from '#shared/products.ts';
import { gradeOf } from '../collection/texts.ts';
import type { Fact } from './Facts.tsx';

const written = ({ values }: FacetMeta, stored: AttrValue): string => {
  if (typeof stored === 'boolean') return stored ? 'ja' : 'nein';
  if (typeof stored === 'number') return formatCount(stored);
  return [stored]
    .flat()
    .map((value) => values?.[value] ?? value)
    .join(', ');
};

/** What is printed on a card besides its text, and what the catalogue knows about it. Every property once. */
export const cardFacts = (print: PrintDetail, game: GameMeta): Fact[] => {
  if (print.product) {
    const { released } = print.set;
    return [
      { label: 'Produktart', value: PRODUCT_NAMES[print.product] },
      ...(released ? [{ label: 'Set erschienen', value: formatDay(released) }] : []),
    ];
  }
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

/** What the owner has noted about these copies of a card. */
export const copyFacts = (row: CollectionRow, quantity: number): Fact[] => [
  { label: 'Variante', value: !row.product && !row.printKey.startsWith('manual/') && row.variant },
  { label: 'Zustand', value: CONDITION_NAMES[row.condition] },
  { label: 'Grading', value: gradeOf(row) },
  { label: 'Lagerort', value: row.location },
  { label: 'Bezahlt', value: row.paid !== null && `${formatMoney(row.paid)}${quantity > 1 ? ' je Stück' : ''}` },
  { label: 'Gekauft am', value: row.paidOn && formatDay(row.paidOn) },
  { label: 'Hinzugefügt am', value: formatDay(dayOf(new Date(row.addedAt))) },
  { label: 'Notiz', value: row.note, stacked: true },
];
