import { BooksIcon } from '@phosphor-icons/react/Books';
import { PlusIcon } from '@phosphor-icons/react/Plus';
import { type MouseEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { kindOf, withKind } from '#shared/report/kind.ts';
import { useCollection } from '../../app/queries.ts';
import { router, useSheet } from '../../app/router.ts';
import { useKept, useWide } from '../../app/screen.ts';
import { Button, IconButton } from '../../ui/Button.tsx';
import { cx } from '../../ui/cx.ts';
import { Screen } from '../../ui/Screen.tsx';
import { startOver, useStartOver } from '../../ui/startOver.ts';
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
import { KindSwitch } from './KindSwitch.tsx';
import { useCardKeys } from './keys.ts';
import { cardInstead } from './lines.ts';
import { EmptyCollection, NoHits } from './NoCards.tsx';
import { useRoomBeside } from './room.ts';
import type { RowActions } from './rowActions.ts';
import { SelectionBar } from './SelectionBar.tsx';
import { Summary } from './Summary.tsx';
import { useSelection } from './selection.ts';
import { useShownCards } from './shown.ts';
import type { Sight } from './sight.ts';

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
  const [room, setRoom] = useState<HTMLDivElement | null>(null);
  const grid = usePictureGrid(room);
  const cards = useShownCards(rows, arrangement, isPictures ? grid.perLine : 1);
  const { shown, lines, found } = cards;

  const { isChoosing, chosen, choosing } = useSelection(rows, isLoaded);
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
  const sight = useRef<Sight>(null);

  useStartOver(place, shown);
  // Ticks take room from the words, and many lines get another height.
  // biome-ignore lint/correctness/useExhaustiveDependencies: whenever choosing begins or ends
  useLayoutEffect(() => sight.current?.stay(), [isChoosing]);

  const actions = useCardActions(choosing.toggle, remove);
  /** The card of the last click, until the next one begins. */
  const pressed = useRef<CollectionRow | null>(null);
  const rowActions = useMemo((): RowActions => {
    const tick: RowActions['tick'] = ({ id }, keys) => {
      if (keys?.shiftKey) choosing.extendTo(id, lines);
      else choosing.toggle(id);
    };
    return {
      tick,
      press: (row, keys) => {
        if (keys.shiftKey || keys.ctrlKey || keys.metaKey) {
          tick(row, keys);
          return;
        }
        pressed.current = row;
        choosing.aim(row.id);
        if (hasRoomBeside) setActive(row.id);
        else if (isChoosing) tick(row);
        else openPage(row);
      },
    };
  }, [choosing, isChoosing, lines, hasRoomBeside, setActive]);
  /** The second press of a double click opens the card, whatever the first one has brought below the pointer. */
  const pressTwice = (event: MouseEvent) => {
    const row = pressed.current;
    pressed.current = null;
    if (!row || event.detail < 2) return;
    event.preventDefault();
    // The first one has ticked it.
    if (isChoosing && !hasRoomBeside) choosing.toggle(row.id);
    openPage(row);
  };
  // Together with what is chosen and no hit of this search, so that one can collect cards over several searches.
  const chooseAll = (isAll: boolean) => choosing.set(isAll ? [...chosen, ...found.map(({ id }) => id)] : []);
  const removeChosen = async () => {
    const gone = isChoosing ? chosenRows : activeRow ? [activeRow] : [];
    // Without any hits, nobody sees that cards are still chosen.
    if (gone.length === 0 || lines.length === 0) return;
    const ids = new Set(gone.map(({ id }) => id));
    const next = active !== null && ids.has(active) ? cardInstead(lines, active, ids) : active;
    setActive(next);
    const ended = choosing.end();
    if (await remove(gone)) return;
    // Trying again has to mean the same cards, unless one has gone on to others.
    setActive((now) => (now === next ? active : now));
    await ended;
    if (isChoosing) choosing.resume(ids);
  };

  const hasCards = rows.length > 0;
  const hasProducts = useMemo(() => rows.some(({ product }) => product), [rows]);
  useCardKeys({
    isOn: wide && hasCards,
    lines,
    isGrid: isPictures,
    active: activeRow ? active : null,
    onActivate: setActive,
    onLook: (id) => sight.current?.look(id)?.item ?? null,
    choosing,
    isChoosing,
    onChooseAll: () => chooseAll(true),
    onOpen: (id) => openPage({ id }),
    onRemove: () => {
      // Only what one can see: the bar for the chosen cards, the details of the active one or the card itself.
      if (isChoosing || beside || sight.current?.look(active)?.item === active) removeChosen();
    },
    search,
    onFocus: () => (table.current ?? place)?.focus({ preventScroll: true }),
  });

  let content = null;
  if (!isLoaded) content = error ? <ErrorState error={error} onRetry={reload} /> : <Waiting />;
  else if (!hasCards) content = <EmptyCollection />;
  else if (lines.length === 0) {
    // What the switch shows is not called a filter, and it stays as it is.
    const kind = hasProducts ? kindOf(shown) : null;
    const hasFilters = shown.filters.length > (kind ? 1 : 0);
    const isNarrowed = hasFilters || shown.search.trim() !== '';
    content = (
      <NoHits
        search={shown.search}
        hasFilters={hasFilters}
        kind={hasProducts ? kind : 'card'}
        onClear={() => cards.clear(isNarrowed ? kind : null)}
      />
    );
  } else {
    content = (
      <div className={cx(css.content, beside && css.split)} data-room onMouseDownCapture={pressTwice}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: only keeps the browser from marking texts */}
        <div
          ref={setPlace}
          className={cx(css.cards, isChoosing && css.choosing)}
          tabIndex={-1}
          onMouseDown={(event) => {
            if (!event.shiftKey) return;
            event.preventDefault();
            getSelection()?.removeAllRanges();
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          }}
        >
          {/* As wide as the cards. When details come or go it is a new one, and measured before anything is drawn. */}
          <div key={beside ? 'beside' : 'alone'} ref={setRoom} />
          <Summary totals={cards.totals} onMissing={cards.findMissing} />
          <Cards
            rows={rows}
            cards={cards}
            arrangement={arrangement}
            onArrange={arrange}
            grid={grid}
            table={table}
            active={activeRow ? active : null}
            sight={sight}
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
            <IconButton label="Hinzufügen" icon={<PlusIcon size={24} />} onClick={() => router.push('/suchen')} />
          </>
        )
      }
      pinned={
        hasCards && (
          <Controls
            rows={rows}
            config={cards.config}
            hasProducts={hasProducts}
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
      {hasProducts && (
        <KindSwitch
          kind={kindOf(cards.config)}
          onChange={(kind) => cards.setFilters(withKind(cards.config, kind).filters)}
        />
      )}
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
        hasProducts={hasProducts}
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
          if (fold) startOver(place);
          arrangeSheet.close();
        }}
      />
      <BulkSheet sheet={bulkSheet} rows={chosenRows} onSaved={choosing.end} />
      <EditSheet sheet={editSheet} />
    </Screen>
  );
}
