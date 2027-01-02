import type { CollectionRow } from '#shared/card.ts';
import { type Cents, formatMoney } from '#shared/money.ts';
import { hasMarketPrice, shareOf } from '#shared/valuation.ts';
import { useSettings } from '../../app/queries.ts';
import { Paper } from '../../ui/Paper.tsx';
import { Change, deductionNote, GRADED_NOTE, PriceNote } from '../../ui/Price.tsx';
import css from './EntryPaper.module.css';
import { Facts } from './Facts.tsx';
import { copyFacts } from './facts.ts';
import { ValueHead } from './ValueHead.tsx';

export interface EntryPaperProps {
  row: CollectionRow;
  /** Number of pieces as it is shown, which may not be saved yet. */
  quantity: number;
  /** Current price in the catalogue, to compare an own price with. */
  market: Cents | null;
}

/** Why an entry has no price, and what to do about it. */
const noPriceText = ({ product, condition }: CollectionRow): string => {
  if (!hasMarketPrice(condition))
    return 'Der Marktpreis gilt nur für versiegelte Ware. Beim Bearbeiten kannst du einen eigenen Preis eintragen.';
  const what = product ? 'dieses Produkt' : 'diese Karte';
  return `Für ${what} gibt es zurzeit keinen Preis. Beim Bearbeiten kannst du einen eigenen eintragen.`;
};

/** An entry as an index card: what it is worth above the red rule, what is noted about it below. */
export const EntryPaper = ({ row, quantity, market }: EntryPaperProps) => {
  const { factors } = useSettings();
  const { price, paid } = row;
  const each = price.value;
  const deduction = deductionNote(shareOf(row, factors));
  const isOpened = !hasMarketPrice(row.condition);
  return (
    <Paper>
      <h2 className="visually-hidden">Wert</h2>
      <ValueHead cents={each === null ? null : each * quantity} flags={price.flags}>
        {each === null ? (
          price.flags.length === 0 && <span>{noPriceText(row)}</span>
        ) : (
          <>
            {quantity > 1 && <span>{`${quantity} × ${formatMoney(each)}`}</span>}
            <PriceNote price={{ ...price, flags: [] }} />
            {row.grader && price.origin !== 'own' && <span>{GRADED_NOTE}</span>}
            {deduction && <span>{deduction}</span>}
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
          {
            label: isOpened ? 'Marktpreis versiegelt' : 'Marktpreis',
            value: (isOpened || price.origin === 'own') && market !== null && formatMoney(market),
          },
          ...copyFacts(row, quantity),
        ]}
      />
    </Paper>
  );
};
