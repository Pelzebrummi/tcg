import type { CollectionRow } from '#shared/card.ts';
import { CONDITION_NAMES, type Condition } from '#shared/conditions.ts';
import { setName } from '#shared/names.ts';

const count = new Intl.NumberFormat('de-DE');

/** "1 Karte" or "1.234 Karten". */
export const cardsText = (pieces: number): string => `${count.format(pieces)} ${pieces === 1 ? 'Karte' : 'Karten'}`;

/** "PSA 9", or null for a card nobody has graded. */
export const gradeOf = ({ grader, grade }: Pick<CollectionRow, 'grader' | 'grade'>): string | null =>
  [grader, grade].filter(Boolean).join(' ') || null;

/** What tells this copy apart. The condition only counts when it is not the usual one. */
export const copyText = (row: CollectionRow, usual: Condition, withSet: boolean): string =>
  [
    withSet && setName(row.set),
    row.variant,
    gradeOf(row) ?? (row.condition !== usual && CONDITION_NAMES[row.condition]),
  ]
    .filter(Boolean)
    .join(', ');
