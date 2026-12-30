import type { ReactNode } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { formatMoney } from '#shared/money.ts';
import type { ReportField } from '#shared/report/field.ts';
import { PRICE_FLAGS } from '#shared/valuation.ts';
import { Amount } from '../../ui/Price.tsx';
import { Cell } from '../reports/Figure.tsx';
import css from './Worth.module.css';

/** Prices nobody should take at face value. Everything else about a price stands with the card itself. */
export const doubtOf = ({ price }: Pick<CollectionRow, 'price'>): string | null => {
  const flag = (['high', 'estimate', 'old'] as const).find((name) => price.flags.includes(name));
  return price.value !== null && flag ? PRICE_FLAGS[flag].label : null;
};

type WorthOfProps = Pick<CollectionRow, 'price'> & Partial<Pick<CollectionRow, 'quantity'>> & { children?: ReactNode };

/** What some pieces are worth together, with a word below when nobody should take the price at face value. */
export const WorthOf = ({ price, quantity = 1, children }: WorthOfProps) => {
  const doubt = doubtOf({ price });
  return (
    <span className={css.worth}>
      <Amount cents={price.value === null ? null : price.value * quantity} />
      {children}
      {doubt && <small>{doubt}</small>}
    </span>
  );
};

export interface WorthProps {
  row: CollectionRow;
  /** What the cards are sorted by, if one would not see it otherwise. */
  figure: ReportField | null;
}

/** What all pieces of an entry are worth, and how that comes about. */
export const Worth = ({ row, figure }: WorthProps) => {
  const { quantity, price } = row;
  return (
    <WorthOf price={price} quantity={quantity}>
      {quantity > 1 && (
        <small>{price.value === null ? `${quantity} Stück` : `${quantity} × ${formatMoney(price.value)}`}</small>
      )}
      {figure && (
        <small>
          <Cell field={figure} row={row} />
        </small>
      )}
    </WorthOf>
  );
};
