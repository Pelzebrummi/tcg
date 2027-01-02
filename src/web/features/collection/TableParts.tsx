import { ArrowDownIcon } from '@phosphor-icons/react/ArrowDown';
import { ArrowUpIcon } from '@phosphor-icons/react/ArrowUp';
import { memo, type ReactNode, type Ref } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { cardName, fullCardName } from '#shared/names.ts';
import { isNumeric, type ReportField, type Totals } from '#shared/report/field.ts';
import { CardPicture } from '../../ui/CardPicture.tsx';
import { cx } from '../../ui/cx.ts';
import { Link } from '../../ui/Link.tsx';
import { Figure } from '../reports/Figure.tsx';
import type { Sort } from './arrange.ts';
import css from './CardsTable.module.css';
import { canGiveWay, headOf, type TableColumn } from './columns.ts';
import { DividerTab } from './Divider.tsx';
import type { CardGroup } from './lines.ts';
import { pressLink, type RowActions } from './rowActions.ts';
import { TableCell } from './TableCell.tsx';

/**
 * Invisible content as wide as the column has to be. Head, rows and totals scroll sideways on their own, so every one
 * of them needs it to come to the same widths.
 */
export const Sizer = memo(({ column: { field, widest, sum } }: { column: TableColumn }) => (
  <span className={css.sizer} aria-hidden>
    <span className={css.head}>{headOf(field)}</span>
    {widest.map((row) => (
      <span key={row.id}>
        <TableCell field={field} row={row} />
      </span>
    ))}
    {isNumeric(field) && sum !== null && (
      <span>
        <Figure field={field} value={sum} />
      </span>
    )}
  </span>
));

export interface HeadCellProps {
  column: TableColumn;
  sort: Sort;
  onSort: (field: ReportField) => void;
}

export const HeadCell = ({ column, sort, onSort }: HeadCellProps) => {
  const { field } = column;
  const dir = sort.field === field.id ? sort.dir : null;
  const Arrow = dir === 'desc' ? ArrowDownIcon : ArrowUpIcon;
  return (
    <th
      scope="col"
      className={cx(css.headCell, field.align === 'end' && css.end)}
      aria-sort={dir ? (dir === 'desc' ? 'descending' : 'ascending') : undefined}
    >
      {field.can.sort ? (
        <button type="button" className={cx(dir && css.sorted)} title={field.label} onClick={() => onSort(field)}>
          {headOf(field)}
          {dir && <Arrow size={12} weight="bold" aria-hidden />}
        </button>
      ) : (
        <span title={field.label}>{headOf(field)}</span>
      )}
      <Sizer column={column} />
    </th>
  );
};

export interface SumsProps {
  /** What the figures belong to. Reaches as far as the first of them. */
  label: ReactNode;
  scope: 'row' | 'rowgroup';
  columns: readonly TableColumn[];
  totals: Totals;
  /** For parts of the table that stand outside of the grid of the rows. */
  withSizers?: boolean;
}

/** A name and the totals in the columns they belong to. */
export const Sums = ({ label, scope, columns, totals, withSizers }: SumsProps) => {
  const hasTotal = ({ field }: TableColumn) => isNumeric(field) && field.total !== null;
  const first = columns.findIndex(hasTotal);
  return (
    <>
      <th scope={scope} className={css.group} style={{ gridArea: `1 / 1 / 2 / ${first < 0 ? -1 : first + 3}` }}>
        {label}
      </th>
      {columns.map((column, at) => {
        const { field } = column;
        return (
          <td
            key={field.id}
            className={cx(css.cell, withSizers && css.open, field.align === 'end' && css.end)}
            style={{ gridArea: `1 / ${at + 3}` }}
          >
            {isNumeric(field) && field.total && <Figure field={field} value={field.total(totals)} />}
            {withSizers && <Sizer column={column} />}
          </td>
        );
      })}
    </>
  );
};

export interface DividerRowProps {
  group: CardGroup;
  columns: readonly TableColumn[];
  isFolded: boolean;
  onFold: (id: string) => void;
}

const DividerCells = ({ group, columns, isFolded, onFold, isCopy }: DividerRowProps & { isCopy?: boolean }) => (
  <Sums
    label={
      <button
        type="button"
        aria-expanded={!isFolded}
        tabIndex={isCopy ? -1 : undefined}
        onClick={() => onFold(group.id)}
      >
        <DividerTab label={group.label} isFolded={isFolded} />
      </button>
    }
    scope="rowgroup"
    columns={columns}
    totals={group.totals}
    withSizers={isCopy}
  />
);

/** Where a line stands among all of them, of which only a part exists. The head is the first row. */
const rowIndex = (index: number) => index + 2;

/** The divider in front of a group, with its totals in the columns. */
export const DividerRow = memo(({ index, ...props }: DividerRowProps & { index: number }) => (
  <tr className={cx(css.row, css.divider, props.isFolded && css.folded)} aria-rowindex={rowIndex(index)}>
    <DividerCells {...props} />
  </tr>
));

export interface HeldRowProps extends Omit<DividerRowProps, 'isFolded'> {
  /** Pixels by which the next divider has pushed it away. */
  shift: number;
  ref: Ref<HTMLTableRowElement>;
}

/** Stands below the head of the table in place of a divider that has scrolled away. */
export const HeldRow = ({ shift, ref, ...props }: HeldRowProps) => (
  <tr
    ref={ref}
    className={cx(css.divider, css.held)}
    style={{ transform: `translateY(${shift}px)` }}
    data-sideways
    aria-hidden
  >
    <DividerCells {...props} isFolded={false} isCopy />
  </tr>
);

export interface CardLineProps {
  index: number;
  row: CollectionRow;
  columns: readonly TableColumn[];
  isActive: boolean;
  isChosen: boolean;
  /** Ends the sheet of its group. */
  isLast: boolean;
  actions: RowActions;
}

/** An entry of the collection in the table. The arrow keys lead to it, so the tab key can pass by all of them. */
export const CardLine = memo(({ index, row, columns, isActive, isChosen, isLast, actions }: CardLineProps) => {
  const name = cardName(row);
  return (
    <tr
      id={`karte-${row.id}`}
      className={cx(css.row, css.card, isActive && css.active, isChosen && css.chosen, isLast && css.last)}
      aria-rowindex={rowIndex(index)}
      aria-selected={isChosen}
      onClick={(event) => {
        const target = event.target as Element;
        if (target.closest('a, input')) return;
        if (target.closest(`.${css.tick}`)) actions.tick(row, event);
        // Whoever has marked a text wants to copy it.
        else if (!getSelection()?.toString()) actions.press(row, event);
      }}
    >
      <td className={css.tick}>
        <input
          type="checkbox"
          tabIndex={-1}
          aria-label={`${name} auswählen`}
          checked={isChosen}
          onChange={(event) => actions.tick(row, event.nativeEvent as MouseEvent)}
        />
      </td>
      <th scope="row" className={css.name}>
        <CardPicture game={row.game} product={row.product} image={row.image} name={name} width={24} />
        <Link
          to={`/sammlung/${row.id}`}
          tabIndex={-1}
          title={fullCardName(row)}
          onClick={(event) => pressLink(event, row, actions)}
        >
          {fullCardName(row)}
        </Link>
      </th>
      {columns.map(({ field }) => (
        <td
          key={field.id}
          className={cx(css.cell, field.align === 'end' && css.end)}
          title={canGiveWay(field) ? field.raw(row) : undefined}
        >
          <TableCell field={field} row={row} />
        </td>
      ))}
    </tr>
  );
});
