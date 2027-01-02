import type { CollectionRow } from '#shared/card.ts';
import { CONDITION_NAMES, type Condition } from '#shared/conditions.ts';
import { setName } from '#shared/names.ts';

/** "PSA 9", or null for a card nobody has graded. */
export const gradeOf = ({ grader, grade }: Pick<CollectionRow, 'grader' | 'grade'>): string | null =>
  [grader, grade].filter(Boolean).join(' ') || null;

/**
 * What tells this copy apart. The condition of a card only counts when it is not the usual one. A product always has
 * it, because its name says already what it is and nothing else would stand there.
 */
export const copyText = (row: CollectionRow, usual: Condition, withSet: boolean): string => {
  const { variant, product, condition } = row;
  const state = gradeOf(row) ?? ((product || condition !== usual) && CONDITION_NAMES[condition]);
  return [withSet && setName(row.set), !product && variant, state].filter(Boolean).join(', ');
};
