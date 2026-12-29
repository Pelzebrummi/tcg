import type { CollectionRow } from '#shared/card.ts';
import { CONDITION_NAMES } from '#shared/conditions.ts';
import { dayOf, formatDay } from '#shared/days.ts';
import { type Cents, formatMoney } from '#shared/money.ts';
import { useSettings } from '../../app/queries.ts';
import { Paper } from '../../ui/Paper.tsx';
import { Change, PriceNote } from '../../ui/Price.tsx';
import { gradeOf } from '../collection/texts.ts';
import css from './EntryPaper.module.css';
import { Facts } from './Facts.tsx';
import { ValueHead } from './ValueHead.tsx';

export interface EntryPaperProps {
  row: CollectionRow;
  /** Number of pieces as it is shown, which may not be saved yet. */
  quantity: number;
  /** Current price in the catalogue, to compare an own price with. */
  market: Cents | null;
}

/** An entry as an index card: what it is worth above the red rule, what is noted about it below. */
export const EntryPaper = ({ row, quantity, market }: EntryPaperProps) => {
  const { factors } = useSettings();
  const { price, condition, grader, paid } = row;
  const each = price.value;
  const isManual = row.printKey.startsWith('manual/');
  const isOwn = price.origin === 'own';
  const deduction = factors.on && !isOwn && grader === null ? 100 - factors.percent[condition] : 0;
  return (
    <Paper>
      <h2 className="visually-hidden">Wert</h2>
      <ValueHead cents={each === null ? null : each * quantity} flags={price.flags}>
        {each === null ? (
          price.flags.length === 0 && (
            <span>
              Für diese Karte gibt es zurzeit keinen Preis. Beim Bearbeiten kannst du einen eigenen eintragen.
            </span>
          )
        ) : (
          <>
            {quantity > 1 && <span>{`${quantity} × ${formatMoney(each)}`}</span>}
            <PriceNote price={{ ...price, flags: [] }} />
            {deduction > 0 && <span>{`mit ${deduction} % Abschlag für den Zustand`}</span>}
            {paid !== null && (
              <span className={css.gain}>
                <Change cents={(each - paid) * quantity} percent={paid > 0 ? (each - paid) / paid : null} />
                gegenüber dem Kaufpreis
              </span>
            )}
          </>
        )}
      </ValueHead>
      <Facts
        facts={[
          { label: 'Variante', value: !isManual && row.variant },
          { label: 'Zustand', value: CONDITION_NAMES[condition] },
          { label: 'Bewertung', value: gradeOf(row) },
          { label: 'Lagerort', value: row.location },
          { label: 'Marktpreis', value: isOwn && market !== null && formatMoney(market) },
          { label: 'Bezahlt', value: paid !== null && `${formatMoney(paid)}${quantity > 1 ? ' je Stück' : ''}` },
          { label: 'Gekauft am', value: row.paidOn && formatDay(row.paidOn) },
          { label: 'Hinzugefügt am', value: formatDay(dayOf(new Date(row.addedAt))) },
          { label: 'Notiz', value: row.note, stacked: true },
        ]}
      />
    </Paper>
  );
};
