import { type RefObject, useCallback, useMemo } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import type { ReportField } from '#shared/report/field.ts';
import { columnsFor } from '#shared/report/kind.ts';
import { useWide } from '../../app/screen.ts';
import type { PictureGrid } from '../../ui/usePictureGrid.ts';
import { useReportFields } from '../filter/filters.ts';
import type { CardActions } from './actions.ts';
import { type Arrangement, sortBy } from './arrange.ts';
import css from './Cards.module.css';
import { CardsList } from './CardsList.tsx';
import { CardsTable } from './CardsTable.tsx';
import { hiddenFigure } from './columns.ts';
import { ListRow } from './ListRow.tsx';
import { useLetterSize } from './letterSize.ts';
import { PictureCell } from './PictureCell.tsx';
import type { RowActions } from './rowActions.ts';
import type { ShownCards } from './shown.ts';
import type { Sight } from './sight.ts';

export interface CardsProps {
  /** The whole collection. */
  rows: readonly CollectionRow[];
  cards: ShownCards;
  arrangement: Arrangement;
  onArrange: (changes: Partial<Arrangement>) => void;
  grid: PictureGrid;
  table: RefObject<HTMLTableElement | null>;
  active: number | null;
  sight: RefObject<Sight | null>;
  isChoosing: boolean;
  chosen: ReadonlySet<number>;
  isAllChosen: boolean;
  onChooseAll: (all: boolean) => void;
  actions: CardActions;
  rowActions: RowActions;
}

/** The cards in the way the person has chosen: pictures, a list on the phone or a table on the desktop. */
export const Cards = ({
  rows,
  cards: { lines, view: asked, folded, fold, totals, shown },
  arrangement: { view, sort, columns },
  onArrange,
  grid: { perLine, width },
  table,
  active,
  sight,
  isChoosing,
  chosen,
  isAllChosen,
  onChooseAll,
  actions,
  rowActions,
}: CardsProps) => {
  const wide = useWide();
  const letterSize = useLetterSize();
  const fields = useReportFields();
  const [divided] = shown.groupBy;
  const figure = hiddenFigure(fields.find(({ id }) => id === shown.sort[0]!.field));
  // What the dividers say does not need a column as well.
  const tableFields = useMemo(
    () =>
      columnsFor(shown, columns).flatMap((id) =>
        id === divided ? [] : (fields.find((field) => field.id === id) ?? []),
      ),
    [shown, columns, divided, fields],
  );
  const onSort = useCallback((field: ReportField) => onArrange({ sort: sortBy(sort, field) }), [onArrange, sort]);

  const drawPictures = useCallback(
    (line: readonly CollectionRow[]) => (
      <div className={css.pictures} style={{ gridTemplateColumns: `repeat(${perLine}, minmax(0, 1fr))` }}>
        {line.map((row) => (
          <PictureCell
            key={row.id}
            row={row}
            width={width}
            figure={figure}
            isActive={wide && row.id === active}
            isChoosing={isChoosing}
            isChosen={chosen.has(row.id)}
            actions={rowActions}
          />
        ))}
      </div>
    ),
    [perLine, width, figure, wide, active, isChoosing, chosen, rowActions],
  );
  const drawRow = useCallback(
    ([row]: readonly CollectionRow[]) =>
      row && (
        <ListRow
          row={row}
          withSet={divided !== 'set'}
          figure={figure}
          isChoosing={isChoosing}
          isChosen={chosen.has(row.id)}
          actions={actions}
        />
      ),
    [divided, figure, isChoosing, chosen, actions],
  );

  if (view === 'list' && wide) {
    return (
      <CardsTable
        key={letterSize}
        ref={table}
        rows={rows}
        lines={lines}
        view={asked}
        totals={totals}
        name={fields.find(({ id }) => id === 'name')!}
        fields={tableFields}
        sort={sort}
        onSort={onSort}
        letterSize={letterSize}
        folded={folded}
        onFold={fold}
        active={active}
        sight={sight}
        chosen={chosen}
        isAllChosen={isAllChosen}
        onChooseAll={onChooseAll}
        actions={rowActions}
      />
    );
  }
  const isPictures = view === 'pictures';
  return (
    <CardsList
      key={isPictures ? perLine : 'list'}
      lines={lines}
      view={asked}
      folded={folded}
      onFold={fold}
      usualHeight={isPictures ? Math.round((width * 88) / 63) + (figure ? 56 : 39) : 82.25}
      active={wide ? active : null}
      sight={sight}
    >
      {isPictures ? drawPictures : drawRow}
    </CardsList>
  );
};
