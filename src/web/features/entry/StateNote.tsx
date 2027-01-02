import type { CollectionRow } from '#shared/card.ts';
import { CONDITION_NAMES, usualCondition } from '#shared/conditions.ts';
import type { ProductType } from '#shared/products.ts';
import { useSettings } from '../../app/queries.ts';
import css from './StateNote.module.css';

export interface StateNoteProps {
  from: Pick<CollectionRow, 'product' | 'grader'>;
  /** What the entry will be about. */
  to: { product: ProductType | null };
}

/** Says what becomes of condition and grading when a card turns out to be a product, or a product to be a card. */
export const StateNote = ({ from, to }: StateNoteProps) => {
  const condition = usualCondition(to.product, useSettings());
  if (Boolean(from.product) === Boolean(to.product)) return null;
  return (
    <p className={css.note}>
      {`Als Zustand gilt danach „${CONDITION_NAMES[condition]}“.`}
      {from.grader && ' Das Grading entfällt.'}
    </p>
  );
};
