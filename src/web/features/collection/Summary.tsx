import { formatCount, piecesText } from '#shared/counts.ts';
import type { Totals } from '#shared/report/field.ts';
import { Amount } from '../../ui/Price.tsx';
import css from './Summary.module.css';

export interface SummaryProps {
  totals: Totals;
  /** Shows only the cards without a price. */
  onMissing: () => void;
}

/** What the visible cards add up to, and how many of them the value does not contain. */
export const Summary = ({ totals, onMissing }: SummaryProps) => (
  <p className={css.summary}>
    <span>{piecesText(totals)}</span>
    <Amount cents={totals.value} />
    {totals.value !== null && totals.withoutPrice > 0 && (
      <button type="button" onClick={onMissing}>{`${formatCount(totals.withoutPrice)} ohne Preis`}</button>
    )}
  </p>
);
