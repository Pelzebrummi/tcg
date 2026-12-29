import type { ReactNode } from 'react';
import { type Cents, formatMoney } from '#shared/money.ts';
import css from './SaveBar.module.css';

export interface SaveBarProps {
  /** Value of one piece. */
  each: Cents | null;
  quantity: number;
  /** The main button. */
  children: ReactNode;
}

/** Last line of a form about a card: what the copies are worth together, and the button that saves them. */
export const SaveBar = ({ each, quantity, children }: SaveBarProps) => (
  <div className={css.bar}>
    <p className={css.worth}>
      <strong>{each === null ? 'kein Preis' : formatMoney(each * quantity)}</strong>
      {each !== null && quantity > 1 && <small>{`${quantity} × ${formatMoney(each)}`}</small>}
    </p>
    {children}
  </div>
);
