import type { CollectionRow } from '#shared/card.ts';
import { kindsText } from '#shared/counts.ts';
import { cardName } from '#shared/names.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { isNumeric, type ReportField } from '#shared/report/field.ts';
import type { ReportResult } from '#shared/report/run.ts';
import { router } from '../../app/router.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { Link } from '../../ui/Link.tsx';
import { TableCell } from '../collection/TableCell.tsx';
import { doubtOf } from '../collection/Worth.tsx';
import css from './CardTable.module.css';
import { widthOf, widthOfFigures } from './columns.ts';
import { type Column, DataTable } from './DataTable.tsx';
import { Figure } from './Figure.tsx';

export interface CardTableProps {
  result: ReportResult;
  sort: ReportConfig['sort'];
  onSort: (field: ReportField, add: boolean) => void;
}

const pathOf = ({ id }: CollectionRow) => `/sammlung/${id}`;

const Content = ({ field, row }: { field: ReportField; row: CollectionRow }) =>
  field.id === 'name' ? (
    <span className={css.card}>
      <CardPicture game={row.game} product={row.product} image={row.image} name={cardName(row)} width={24} />
      <span className={css.text}>{field.show(row)}</span>
    </span>
  ) : (
    <TableCell field={field} row={row} />
  );

/** Room for the mark before a price nobody should take at face value. */
const MARK = 17;
const MARKED: ReadonlySet<string> = new Set(['price', 'value']);

const widthIn = (field: ReportField, rows: readonly CollectionRow[], total: number | null): Column<never>['width'] => {
  if (!isNumeric(field)) return widthOf(field);
  const [least, share] = widthOfFigures(field, [total, ...rows.map(field.read)]);
  const isMarked = MARKED.has(field.id) && rows.some((row) => doubtOf(row) !== null);
  return [isMarked ? least + MARK : least, share];
};

/** The cards of a report on the desktop, with the chosen columns and their totals. */
export const CardTable = ({ result: { rows, columns, totals }, sort, onSort }: CardTableProps) => (
  <DataTable
    label={kindsText(totals)}
    columns={columns.map((field, at): Column<CollectionRow> => {
      const total = isNumeric(field) && field.total ? field.total(totals) : null;
      return {
        id: field.id,
        label: field.label,
        end: field.align === 'end',
        width: widthIn(field, rows, total),
        sort: field.can.sort ? field : undefined,
        cell: (row) =>
          at === 0 ? (
            <Link to={pathOf(row)} className={css.link}>
              <Content field={field} row={row} />
            </Link>
          ) : (
            <Content field={field} row={row} />
          ),
        hint: isNumeric(field) ? undefined : field.show,
        total: isNumeric(field) && field.total ? <Figure field={field} value={total} /> : undefined,
      };
    })}
    rows={rows}
    keyOf={({ id }) => id}
    sort={sort}
    onSort={onSort}
    onOpen={(row) => router.push(pathOf(row))}
  />
);
