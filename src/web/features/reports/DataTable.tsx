import { ArrowDownIcon } from '@phosphor-icons/react/ArrowDown';
import { ArrowUpIcon } from '@phosphor-icons/react/ArrowUp';
import { type CSSProperties, type MouseEvent, type ReactNode, type UIEvent, useRef } from 'react';
import type { ReportConfig } from '#shared/report/config.ts';
import type { ReportField } from '#shared/report/field.ts';
import { cx } from '../../ui/cx.ts';
import css from './DataTable.module.css';
import { useWindowRows } from './windowRows.ts';

export interface Column<T> {
  id: string;
  label: string;
  /** Puts figures at the end of the column, so that their digits line up. */
  end?: boolean;
  /** Width in pixels, and how much of the spare room the column takes compared to the others. */
  width: readonly [least: number, share: number];
  /** What a click on the head sorts by. */
  sort?: ReportField | undefined;
  /** The first column has to contain the link or button that opens the row. */
  cell: (row: T) => ReactNode;
  /** The whole text, for the mouse on a cell that is too narrow for it. */
  hint?: ((row: T) => string) | undefined;
  /** In the last line. */
  total?: ReactNode;
}

export interface DataTableProps<T> {
  /** What the table contains, for screen readers. */
  label: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  keyOf: (row: T) => string | number;
  sort: ReportConfig['sort'];
  /** `add` is true for a click with the shift key: the column comes after the others. */
  onSort: (field: ReportField, add: boolean) => void;
  /** Does the same as the link in the first column, for a click anywhere in the row. */
  onOpen: (row: T) => void;
}

interface HeadCellProps {
  column: Pick<Column<never>, 'label' | 'end' | 'sort'>;
  sort: ReportConfig['sort'];
  onSort: (field: ReportField, add: boolean) => void;
}

const HeadCell = ({ column: { label, end, sort: field }, sort, onSort }: HeadCellProps) => {
  const at = field ? sort.findIndex((key) => key.field === field.id) : -1;
  const isDown = sort[at]?.dir === 'desc';
  const Arrow = isDown ? ArrowDownIcon : ArrowUpIcon;
  return (
    <th
      scope="col"
      className={cx(css.cell, end && css.end)}
      aria-sort={at === 0 ? (isDown ? 'descending' : 'ascending') : undefined}
    >
      {field ? (
        <button
          type="button"
          className={cx(css.sort, at >= 0 && css.sorted)}
          title="Klick sortiert, mit Umschalttaste als weiteres Kriterium"
          onClick={(event) => onSort(field, event.shiftKey)}
        >
          <span>{label}</span>
          {at >= 0 && <Arrow size={12} weight="bold" aria-hidden />}
          {at >= 0 && sort.length > 1 && <small>{at + 1}</small>}
        </button>
      ) : (
        label
      )}
    </th>
  );
};

/**
 * A table in the scrolling page: its head stays below the filters, its totals stay at the lower edge, and only the
 * visible rows exist. Tables that are too wide scroll sideways with the first column staying in place.
 */
export const DataTable = <T,>({ label, columns, rows, keyOf, sort, onSort, onOpen }: DataTableProps<T>) => {
  const table = useRef<HTMLTableElement>(null);
  const head = useRef<HTMLTableSectionElement>(null);
  const foot = useRef<HTMLTableSectionElement>(null);
  const { box, visible, style } = useWindowRows<HTMLTableSectionElement>({
    name: label,
    count: rows.length,
    size: 40,
    keyOf: (index) => keyOf(rows[index]!),
  });

  // The first and the last column also hold the margin of the card.
  const widths = columns.map(({ width: [least, share] }, at) => ({
    least: at === 0 || at === columns.length - 1 ? least + 9 : least,
    share,
  }));
  const layout = {
    '--columns': widths.map(({ least, share }) => `minmax(${least}px, ${share}fr)`).join(' '),
    '--least': `${widths.reduce((sum, { least }) => sum + least, 0)}px`,
  } as CSSProperties;
  const free = columns.findIndex(({ total }) => total === undefined);
  /** Head, rows and last line scroll sideways on their own, so one follows the other. */
  const align = ({ currentTarget: { scrollLeft } }: UIEvent) => {
    for (const part of [head, box, foot]) if (part.current) part.current.scrollLeft = scrollLeft;
    table.current?.toggleAttribute('data-moved', scrollLeft > 0);
  };
  const sortFromTop = (field: ReportField, add: boolean) => {
    onSort(field, add);
    // Someone who is far down wants to see what comes first now.
    const above = box.current!.getBoundingClientRect().top - head.current!.getBoundingClientRect().bottom;
    if (above < 0) window.scrollBy(0, above);
  };
  const open = (event: MouseEvent, row: T) => {
    const isLink = (event.target as Element).closest('a, button') !== null;
    if (!isLink && !getSelection()?.toString()) onOpen(row);
  };

  return (
    <table ref={table} className={css.table} style={layout} aria-label={label} aria-rowcount={rows.length + 1}>
      <thead ref={head} className={css.head} onScroll={align}>
        <tr className={css.row}>
          {columns.map((column) => (
            <HeadCell key={column.id} column={column} sort={sort} onSort={sortFromTop} />
          ))}
        </tr>
      </thead>
      <tbody ref={box} className={css.body} style={style} onScroll={align}>
        {visible.map((index) => {
          const row = rows[index]!;
          return (
            <tr
              key={keyOf(row)}
              className={cx(css.row, css.entry)}
              aria-rowindex={index + 2}
              onClick={(event) => open(event, row)}
            >
              {columns.map(({ id, end, cell, hint }) => (
                <td key={id} className={cx(css.cell, end && css.end)} title={hint?.(row)}>
                  {cell(row)}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
      <tfoot ref={foot} className={css.foot} onScroll={align}>
        <tr className={css.row}>
          {columns.map(({ id, end, total }, at) => (
            <td key={id} className={cx(css.cell, end && css.end)}>
              {at === free ? 'Gesamt' : total}
            </td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
};
