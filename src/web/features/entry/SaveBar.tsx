import type { ReactNode } from 'react';
import type { EntryFields } from '#shared/api.ts';
import type { PriceInfo } from '#shared/card.ts';
import { formatMoney } from '#shared/money.ts';
import { hasMarketPrice, reduce, shareOf } from '#shared/valuation.ts';
import { useSettings } from '../../app/queries.ts';
import { deductionNote } from '../../ui/Price.tsx';
import { doubtOf } from '../collection/Worth.tsx';
import css from './SaveBar.module.css';

export interface SaveBarProps {
  /** Market price of one piece. It does not count for an opened product. */
  market?: PriceInfo;
  /** The copies as they would be saved. Without them it is about the card itself. */
  entry?: Pick<EntryFields, 'condition' | 'grader' | 'ownPrice' | 'quantity'>;
  /** The main button. */
  children: ReactNode;
}

/** Last line of a form about a card: what the copies will count in the collection, and the button that saves them. */
export const SaveBar = ({ market: published, entry, children }: SaveBarProps) => {
  const { factors } = useSettings();
  const market = !entry || hasMarketPrice(entry.condition) ? published : undefined;
  const { ownPrice = null, quantity = 1 } = entry ?? {};
  const percent = entry && market?.value ? shareOf(entry, factors) : 100;
  const each = ownPrice ?? (market?.value ? reduce(market.value, percent) : null);
  const doubt = ownPrice === null && market ? doubtOf({ price: market }) : null;
  const deduction = deductionNote(percent);
  return (
    <div className={css.bar}>
      <p className={css.worth}>
        <strong>{each === null ? 'kein Preis' : formatMoney(each * quantity)}</strong>
        {each !== null && quantity > 1 && <span>{`${quantity} × ${formatMoney(each)}`}</span>}
        {doubt && <span>{doubt}</span>}
      </p>
      {deduction && <p className={css.deduction}>{deduction}</p>}
      {children}
    </div>
  );
};
