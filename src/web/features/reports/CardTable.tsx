import type { CollectionRow } from '#shared/card.ts';
import { cardName } from '#shared/names.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { isNumeric, type ReportField } from '#shared/report/field.ts';
import type { ReportResult } from '#shared/report/run.ts';
import { router } from '../../app/router.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { Link } from '../../ui/Link.tsx';
import css from './CardTable.module.css';
import { widthOf, widthOfFigures } from './columns.ts';
import { type Column, DataTable } from './DataTable.tsx';
import { Cell, Figure } from './Figure.tsx';

export interface CardTableProps {
  result: ReportResult;
  sort: ReportConfig['sort'];
  onSort: (field: ReportField, add: boolean) => void;
}

const pathOf = ({ id }: CollectionRow) => `/sammlung/${id}`;

const Content = ({ field, row }: { field: ReportField; row: CollectionRow }) =>
  field.id === 'name' ? (
    <span className={css.card}>
      <CardPicture game={row.game} image={row.image} name={cardName(row)} width={24} />
      <span className={css.text}>{field.show(row)}</span>
    </span>
  ) : (
    <Cell field={field} row={row} />
  );

/** The cards of a report on the desktop, with the chosen columns and their totals. */
export const CardTable = ({ result: { rows, columns, totals }, sort, onSort }: CardTableProps) => (
  <DataTable
    label="Karten"
    columns={columns.map((field, at): Column<CollectionRow> => {
      const total = isNumeric(field) && field.total ? field.total(totals) : null;
      return {
        id: field.id,
        label: field.label,
        end: field.align === 'end',
        width: isNumeric(field) ? widthOfFigures(field, [total, ...rows.map(field.read)]) : widthOf(field),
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
