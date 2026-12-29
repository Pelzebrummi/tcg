import { ArrowDownIcon } from '@phosphor-icons/react/ArrowDown';
import { ArrowUpIcon } from '@phosphor-icons/react/ArrowUp';
import type { PriceInfo } from '#shared/card.ts';
import { formatDay } from '#shared/days.ts';
import { type Cents, formatChange, formatMoney } from '#shared/money.ts';
import type { PriceFlag } from '#shared/valuation.ts';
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

/** Short name and explanation of every hint a price can carry. */
export const FLAGS: Record<PriceFlag, { label: string; text: string }> = {
  estimate: {
    label: 'Schätzung',
    text: 'Für diese Sprache gibt es keinen Preis. Der Wert stammt vom japanischen Druck.',
  },
  old: { label: 'Älterer Preis', text: 'Zurzeit gibt es keinen aktuellen Preis. Das ist der letzte bekannte.' },
  offer: { label: 'Nur Angebote', text: 'Bisher gibt es nur Angebotspreise, aber keinen Marktwert.' },
  held: { label: 'Preissprung', text: 'Der neue Preis weicht extrem ab. Bis er sich bestätigt, gilt der alte.' },
  thin: { label: 'Schwankt stark', text: 'Die veröffentlichten Preise liegen weit auseinander.' },
};

const ORIGINS = { own: 'eigener Preis', cardmarket: 'Cardmarket', tcgplayer: 'TCGplayer' } as const;

/** Where a price comes from and what to know about it, in one line. */
export const PriceNote = ({ price }: { price: PriceInfo }) => {
  const parts = [
    price.origin && ORIGINS[price.origin],
    price.day && `vom ${formatDay(price.day)}`,
    ...price.flags.map((flag) => FLAGS[flag].label),
  ].filter(Boolean);
  return <span className={css.note}>{parts.join(', ')}</span>;
};
