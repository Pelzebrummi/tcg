import { type CSSProperties, type RefObject, useCallback, useMemo, useRef, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { kindsText, piecesText } from '#shared/counts.ts';
import type { ReportField, Totals } from '#shared/report/field.ts';
import { cx } from '../../ui/cx.ts';
import { movePage } from '../../ui/longList.ts';
import { useSideways } from '../reports/sideways.ts';
import type { Sort } from './arrange.ts';
import css from './CardsTable.module.css';
import { columnOf } from './columns.ts';
import { HeldDivider } from './HeldDivider.tsx';
import type { Line } from './lines.ts';
import { useListWindow } from './listWindow.ts';
import type { RowActions } from './rowActions.ts';
import type { Sight } from './sight.ts';
import { CardLine, DividerRow, HeadCell, Sizer, Sums } from './TableParts.tsx';
import { useTracks } from './tracks.ts';

/** Heights with letters of 15 pixels. */
const ROW = 40;
const DIVIDER = 50;

export interface CardsTableProps {
  /** Takes the focus while the arrow keys are used. */
  ref: RefObject<HTMLTableElement | null>;
  /** The whole collection. It decides how wide the columns are, so that they stay as they are while one searches. */
  rows: readonly CollectionRow[];
  lines: readonly Line[];
  view: unknown;
  totals: Totals;
  /** The name, which is always there, and what the person has chosen. */
  name: ReportField;
  fields: readonly ReportField[];
  sort: Sort;
  onSort: (field: ReportField) => void;
  /** In pixels. The rows grow with them. */
  letterSize: number;
  folded: ReadonlySet<string>;
  onFold: (id: string) => void;
  active: number | null;
  sight: RefObject<Sight | null>;
  chosen: ReadonlySet<number>;
  isAllChosen: boolean;
  onChooseAll: (all: boolean) => void;
  actions: RowActions;
}

/**
 * The collection on the desktop. The page scrolls it up and down; its head stays below the filters and its totals at
 * the lower edge. Too many columns scroll sideways inside of it.
 */
export const CardsTable = ({
  ref,
  rows,
  lines,
  view,
  totals,
  name,
  fields,
  sort,
  onSort,
  letterSize,
  folded,
  onFold,
  active,
  sight,
  chosen,
  isAllChosen,
  onChooseAll,
  actions,
}: CardsTableProps) => {
  const [head, setHead] = useState<HTMLTableSectionElement | null>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const columns = useMemo(() => fields.map((field) => columnOf(field, rows)), [fields, rows]);
  useTracks(ref, columns);
  const align = useSideways(ref, 'Karten');
  const isDivided = lines[0]?.kind === 'divider';
  const rowHeight = Math.round((ROW * letterSize) / 15);
  const dividerHeight = isDivided ? Math.round((DIVIDER * letterSize) / 15) : 0;
  const heightOf = ({ kind }: Line) => (kind === 'divider' ? dividerHeight : rowHeight);
  const { virtualizer, margin } = useListWindow({ lines, view, box: body, heightOf, active, sight });
  const startOf = useCallback((index: number) => virtualizer.measurementsCache[index]?.start ?? 0, [virtualizer]);

  const fold = (id: string) => {
    const above = startOf(lines.findIndex(({ key }) => key === id)) - scrollY - head!.getBoundingClientRect().bottom;
    // A divider that is held below the head stays there when the cards behind it disappear.
    if (above < 0) movePage(scrollY + above);
    onFold(id);
  };

  const items = virtualizer.getVirtualItems();
  return (
    <table
      ref={ref}
      // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the arrow keys move from card to card
      role="grid"
      className={css.table}
      style={{ '--row': `${rowHeight}px`, '--divider': `${dividerHeight}px` } as CSSProperties}
      tabIndex={0}
      aria-label={kindsText(totals)}
      aria-multiselectable
      aria-rowcount={lines.length + 1}
      aria-activedescendant={active === null ? undefined : `karte-${active}`}
    >
      <thead ref={setHead} className={css.top}>
        <tr className={isDivided ? css.labels : css.ruled} data-sideways onScroll={align}>
          <th className={css.tick}>
            <input
              type="checkbox"
              aria-label="Alle auswählen"
              checked={isAllChosen}
              ref={(box) => {
                if (box) box.indeterminate = chosen.size > 0 && !isAllChosen;
              }}
              onChange={(event) => onChooseAll(event.target.checked)}
            />
          </th>
          <HeadCell column={{ field: name, widest: [], sum: null }} sort={sort} onSort={onSort} />
          {columns.map((column) => (
            <HeadCell key={column.field.id} column={column} sort={sort} onSort={onSort} />
          ))}
        </tr>
        {isDivided && head && (
          <HeldDivider
            lines={lines}
            startOf={startOf}
            height={dividerHeight}
            head={head}
            body={body}
            columns={columns}
            folded={folded}
            onFold={fold}
          />
        )}
      </thead>
      <tbody
        ref={body}
        className={css.body}
        style={{ height: virtualizer.getTotalSize(), paddingTop: (items[0]?.start ?? margin) - margin }}
        data-sideways
        onScroll={align}
      >
        <tr className={css.row} aria-hidden>
          {columns.map((column, at) => (
            <td
              key={column.field.id}
              className={cx(css.cell, css.open, column.field.align === 'end' && css.end)}
              style={{ gridColumn: at + 3 }}
            >
              <Sizer column={column} />
            </td>
          ))}
        </tr>
        {items.map(({ index, key }) => {
          const line = lines[index]!;
          const { group } = line;
          if (line.kind === 'divider') {
            return (
              <DividerRow
                key={key}
                index={index}
                group={group}
                columns={columns}
                isFolded={folded.has(group.id)}
                onFold={onFold}
              />
            );
          }
          const row = line.rows[0]!;
          return (
            <CardLine
              key={key}
              index={index}
              row={row}
              columns={columns}
              isActive={row.id === active}
              isChosen={chosen.has(row.id)}
              isLast={lines[index + 1]?.group !== group}
              actions={actions}
            />
          );
        })}
      </tbody>
      <tfoot className={css.foot}>
        <tr className={css.totals} data-sideways onScroll={align}>
          <Sums label={piecesText(totals)} scope="row" columns={columns} totals={totals} withSizers />
        </tr>
      </tfoot>
    </table>
  );
};
