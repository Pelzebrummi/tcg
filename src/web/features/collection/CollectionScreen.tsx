import { BooksIcon } from '@phosphor-icons/react/Books';
import { PlusIcon } from '@phosphor-icons/react/Plus';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { useCollection } from '../../app/queries.ts';
import { router, useSheet } from '../../app/router.ts';
import { useKept, useWide } from '../../app/screen.ts';
import { Button, IconButton } from '../../ui/Button.tsx';
import { cx } from '../../ui/cx.ts';
import { Screen } from '../../ui/Screen.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import { usePictureGrid } from '../../ui/usePictureGrid.ts';
import { type EditRequest, EditSheet } from '../entry/EditSheet.tsx';
import { type FilterRequest, FilterSheet } from '../filter/FilterSheet.tsx';
import { type ArrangePage, ArrangeSheet } from './ArrangeSheet.tsx';
import { useCardActions, useRemoval } from './actions.ts';
import { useArrangement } from './arrange.ts';
import { BulkSheet } from './BulkSheet.tsx';
import { Cards } from './Cards.tsx';
import css from './CollectionScreen.module.css';
import { Controls } from './Controls.tsx';
import { Details } from './Details.tsx';
import { useCardKeys } from './keys.ts';
import { cardInstead } from './lines.ts';
import { EmptyCollection, NoHits } from './NoCards.tsx';
import { useRoomBeside } from './room.ts';
import type { RowActions } from './rowActions.ts';
import { SelectionBar } from './SelectionBar.tsx';
import { Summary } from './Summary.tsx';
import { useSelection } from './selection.ts';
import { useShownCards } from './shown.ts';

const openPage = ({ id }: Pick<CollectionRow, 'id'>) => router.push(`/sammlung/${id}`);

/** Everything the owner has. */
export default function CollectionScreen() {
  const wide = useWide();
  const hasRoomBeside = useRoomBeside();
  const { rows: all, isLoaded, error, reload } = useCollection();
  const [rows, remove] = useRemoval(all);
  const [arrangement, arrange] = useArrangement();
  const isPictures = arrangement.view === 'pictures';
  const [place, setPlace] = useState<HTMLDivElement | null>(null);
  const grid = usePictureGrid(place);
  const cards = useShownCards(rows, arrangement, isPictures ? grid.perLine : 1);
  const { shown, lines, found } = cards;

  const { isChoosing, chosen, choosing } = useSelection();
  const chosenRows = useMemo(() => rows.filter(({ id }) => chosen.has(id)), [rows, chosen]);
  const isAllChosen = chosen.size > 0 && found.every(({ id }) => chosen.has(id));
  const [active, setActive] = useKept<number | null>('active', null);
  const activeRow = active === null ? undefined : found.find(({ id }) => id === active);
  const beside = hasRoomBeside ? activeRow : undefined;

  const filterSheet = useSheet<FilterRequest>('filter');
  const arrangeSheet = useSheet<ArrangePage>('ansicht');
  const bulkSheet = useSheet('alle-bearbeiten');
  const editSheet = useSheet<EditRequest>('edit');
  const search = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLTableElement>(null);

  // Another order or other cards begin at the top again.
  const last = useRef(shown);
  useLayoutEffect(() => {
    if (last.current === shown || !place) return;
    last.current = shown;
    const covered = Number.parseFloat(getComputedStyle(place).scrollMarginTop);
    if (place.getBoundingClientRect().top < covered) place.scrollIntoView();
  }, [shown, place]);

  const actions = useCardActions(choosing.toggle, remove);
  const rowActions = useMemo((): RowActions => {
    const tick: RowActions['tick'] = ({ id }, keys) => {
      if (keys?.shiftKey) choosing.extendTo(id, lines);
      else choosing.toggle(id);
    };
    return {
      tick,
      open: openPage,
      press: (row, keys) => {
        if (keys.shiftKey || keys.ctrlKey || keys.metaKey) {
          tick(row, keys);
          return;
        }
        choosing.aim(row.id);
        if (hasRoomBeside) setActive(row.id);
        else if (isChoosing) tick(row);
        else openPage(row);
      },
    };
  }, [choosing, isChoosing, lines, hasRoomBeside, setActive]);
  const chooseAll = (isAll: boolean) => choosing.set(isAll ? found.map(({ id }) => id) : []);
  const removeChosen = () => {
    const gone = isChoosing ? chosenRows : activeRow ? [activeRow] : [];
    // Without any hits, nobody sees that cards are still chosen.
    if (gone.length === 0 || lines.length === 0) return;
    if (active !== null) setActive(cardInstead(lines, active, new Set(gone.map(({ id }) => id))));
    actions.remove(gone);
    choosing.end();
  };

  const hasCards = rows.length > 0;
  useCardKeys({
    isOn: wide && hasCards,
    lines,
    isGrid: isPictures,
    active: activeRow ? active : null,
    onActivate: setActive,
    choosing,
    isChoosing,
    onChooseAll: () => chooseAll(true),
    onOpen: (id) => openPage({ id }),
    onRemove: removeChosen,
    search,
    onFocus: () => (table.current ?? place)?.focus({ preventScroll: true }),
  });

  let content = null;
  if (!isLoaded) content = error ? <ErrorState error={error} onRetry={reload} /> : <Waiting />;
  else if (!hasCards) content = <EmptyCollection />;
  else if (lines.length === 0) {
    content = <NoHits search={shown.search} hasFilters={shown.filters.length > 0} onClear={cards.clear} />;
  } else {
    content = (
      <div className={cx(css.content, beside && css.split)} data-room>
        <div ref={setPlace} className={cx(css.cards, isChoosing && css.choosing)} tabIndex={-1}>
          <Summary totals={cards.totals} onMissing={cards.findMissing} />
          <Cards
            rows={rows}
            cards={cards}
            arrangement={arrangement}
            onArrange={arrange}
            grid={grid}
            table={table}
            active={activeRow ? active : null}
            isChoosing={isChoosing}
            chosen={chosen}
            isAllChosen={isAllChosen}
            onChooseAll={chooseAll}
            actions={actions}
            rowActions={rowActions}
          />
          {isChoosing && (
            <SelectionBar
              rows={chosenRows}
              isAll={isAllChosen}
              onAll={chooseAll}
              onEdit={() => bulkSheet.open(undefined)}
              onRemove={removeChosen}
              onEnd={choosing.end}
            />
          )}
        </div>
        {beside && (
          <Details
            key={beside.id}
            row={beside}
            onEdit={() => editSheet.open({ id: beside.id })}
            onClose={() => setActive(null)}
          />
        )}
      </div>
    );
  }

  return (
    <Screen
      title="Sammlung"
      actions={
        isChoosing && !wide ? (
          <Button kind="plain" onClick={choosing.end}>
            Fertig
          </Button>
        ) : (
          <>
            <IconButton label="Sets" icon={<BooksIcon size={24} />} onClick={() => router.push('/sets')} />
            <IconButton label="Karte hinzufügen" icon={<PlusIcon size={24} />} onClick={() => router.push('/suchen')} />
          </>
        )
      }
      pinned={
        hasCards && (
          <Controls
            rows={rows}
            config={cards.config}
            arrangement={arrangement}
            search={search}
            onSearch={cards.setSearch}
            onFilters={cards.setFilters}
            onOpenFilter={(field) => filterSheet.open({ field })}
            onOpenArrangement={() => arrangeSheet.open('start')}
          />
        )
      }
    >
      {content}
      <FilterSheet
        sheet={filterSheet}
        rows={rows}
        config={cards.config}
        onChange={({ filters }) => cards.setFilters(filters)}
      />
      <ArrangeSheet
        sheet={arrangeSheet}
        rows={rows}
        arrangement={arrangement}
        onArrange={arrange}
        onChoose={() => {
          // Choosing is a step of its own, which begins when the history has left the sheet.
          addEventListener('popstate', choosing.start, { once: true });
          arrangeSheet.close();
        }}
        isFolded={cards.isAllFolded}
        onFoldAll={(fold) => {
          cards.foldAll(fold);
          if (fold) place?.scrollIntoView();
          arrangeSheet.close();
        }}
      />
      <BulkSheet sheet={bulkSheet} rows={chosenRows} onSaved={choosing.end} />
      <EditSheet sheet={editSheet} />
    </Screen>
  );
}
