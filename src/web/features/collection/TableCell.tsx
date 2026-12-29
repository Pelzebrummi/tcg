import { ClockCounterClockwiseIcon } from '@phosphor-icons/react/ClockCounterClockwise';
import type { CollectionRow } from '#shared/card.ts';
import type { ReportField } from '#shared/report/field.ts';
import { Cell } from '../reports/Figure.tsx';
import css from './TableCell.module.css';
import { doubtOf } from './Worth.tsx';

/** What a column of the table shows of a card. Estimates and old prices carry a mark. */
export const TableCell = ({ field, row }: { field: ReportField; row: CollectionRow }) => {
  const doubt = field.id === 'price' || field.id === 'value' ? doubtOf(row) : null;
  return (
    <>
      {doubt && (
        <span className={css.doubt} title={doubt}>
          {row.price.flags.includes('estimate') ? (
            '≈'
          ) : (
            <ClockCounterClockwiseIcon size={13} weight="bold" aria-hidden />
          )}
          <span className="visually-hidden">{doubt}</span>
        </span>
      )}
      <Cell field={field} row={row} />
    </>
  );
};
