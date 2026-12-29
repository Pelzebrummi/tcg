import type { ReactNode } from 'react';
import type { Cents } from '#shared/money.ts';
import { PRICE_FLAGS, type PriceFlag } from '#shared/valuation.ts';
import { HeroAmount } from '../../ui/HeroAmount.tsx';
import css from './ValueHead.module.css';

export interface ValueHeadProps {
  cents: Cents | null;
  /** What to know about the figure. Every hint is named and explained. */
  flags: readonly PriceFlag[];
  /** Lines right below the amount: where it comes from, how it is made up. */
  children: ReactNode;
}

/** The value as the headline of an index card. The details follow below its red rule. */
export const ValueHead = ({ cents, flags, children }: ValueHeadProps) => (
  <div className={css.head}>
    <HeroAmount cents={cents} />
    <div className={css.notes}>{children}</div>
    {flags.map((flag) => (
      <p key={flag} className={css.hint}>
        <strong>{PRICE_FLAGS[flag].label}.</strong> {PRICE_FLAGS[flag].text}
      </p>
    ))}
  </div>
);
