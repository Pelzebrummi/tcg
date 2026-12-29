import type { CSSProperties } from 'react';
import { type Cents, formatMoney } from '#shared/money.ts';
import css from './HeroAmount.module.css';

/** The one large amount of an index card. It is always one line and gets smaller where there is not enough room. */
export const HeroAmount = ({ cents }: { cents: Cents | null }) => {
  const text = cents === null ? 'kein Preis' : formatMoney(cents);
  return (
    <div className={css.frame}>
      <p className={css.amount} style={{ '--length': text.length } as CSSProperties}>
        {text}
      </p>
    </div>
  );
};
