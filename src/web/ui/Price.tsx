import { ArrowDownIcon } from '@phosphor-icons/react/ArrowDown';
import { ArrowUpIcon } from '@phosphor-icons/react/ArrowUp';
import type { PriceInfo } from '#shared/card.ts';
import { formatDay } from '#shared/days.ts';
import { type Cents, formatChange, formatMoney } from '#shared/money.ts';
import { PRICE_FLAGS } from '#shared/valuation.ts';
import { cx } from './cx.ts';
import css from './Price.module.css';

/** An amount in the label typeface. Without a value it says so and never shows 0 €. */
export const Amount = ({ cents, missing = 'kein Preis' }: { cents: Cents | null; missing?: string }) =>
  cents === null ? (
    <span className={css.missing}>{missing}</span>
  ) : (
    <span className={css.amount}>{formatMoney(cents)}</span>
  );

export interface ChangeProps {
  cents: Cents | null;
  /** As a share, 0.034 for 3.4 %. */
  percent?: number | null;
  /** Puts the percentage below the amount, for lists. */
  stacked?: boolean;
}

/** A gain or loss with arrow and sign, so that it does not depend on the colour. */
export const Change = ({ cents, percent, stacked }: ChangeProps) => {
  if (cents === null) return null;
  const Arrow = cents > 0 ? ArrowUpIcon : cents < 0 ? ArrowDownIcon : null;
  return (
    <span className={cx(css.change, stacked && css.stacked, cents > 0 && css.gain, cents < 0 && css.loss)}>
      {Arrow && <Arrow size={13} weight="bold" aria-hidden />}
      {cents === 0 ? 'unverändert' : formatChange(cents)}
      {percent !== undefined && percent !== null && cents !== 0 && (
        <span className={css.percent}>{formatPercent(percent)}</span>
      )}
    </span>
  );
};

const percentFormat = new Intl.NumberFormat('de-DE', {
  style: 'percent',
  signDisplay: 'exceptZero',
  maximumFractionDigits: 1,
});
/** 0.034 becomes "+3,4 %". */
export const formatPercent = (share: number): string => percentFormat.format(share);

/** Says that a price is only this share of the market price, because of the condition. Null for all of it. */
export const deductionNote = (percent: number): string | null =>
  percent < 100 ? `mit ${100 - percent} % Abschlag für den Zustand` : null;

/** What to know about the market price of a graded card. */
export const GRADED_NOTE = 'Der Marktpreis gilt für ungegradete Karten, ein eigener Preis hat Vorrang.';

const ORIGINS = { own: 'Eigener Preis', cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer' } as const;

/** Where a price comes from and what to know about it, in one line. */
export const PriceNote = ({ price }: { price: PriceInfo }) => {
  const { origin, day, flags } = price;
  const source = [origin && ORIGINS[origin], day && `vom ${formatDay(day)}`].filter(Boolean).join(' ');
  const parts = [source, ...flags.map((flag) => PRICE_FLAGS[flag].label)].filter(Boolean);
  return <span className={css.note}>{parts.join('. ')}</span>;
};
