import { useEffect, useEffectEvent, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { router, useSheet } from '../../app/router.ts';
import { useKept } from '../../app/screen.ts';
import { createStore, useStore } from '../../app/store.ts';
import { comingBack, useReturned } from '../../app/unsaved.ts';
import { holdUpdates } from '../../app/update.ts';
import { cardsBetween, cardsIn, type Line } from './lines.ts';

/** Name of the step in the history. */
export const SELECTION = 'auswahl';
const NOTHING: ReadonlySet<number> = new Set();

/** What a form for the chosen cards brings along when it is opened again. */
export interface Bulk {
  ids: readonly number[];
}

const createChoosing = (first: ReadonlySet<number>) => {
  const { key } = router.place();
  const chosen = createStore(first);
  /** The card touched last. A range begins there. */
  let anchor: number | null = null;
  /** What was chosen before the range one is just making longer or shorter, and the list that range is in. */
  let before: ReadonlySet<number> | null = null;
  let among: readonly Line[] | null = null;
  const choose = (ids: ReadonlySet<number>) => {
    before = null;
    chosen.set(ids);
  };
  const start = () => {
    if (router.place().sheets.some(({ name }) => name === SELECTION)) return;
    choose(NOTHING);
    router.openMode(SELECTION);
  };
  return {
    chosen,
    start,
    aim: (id: number) => {
      anchor = id;
      before = null;
    },
    toggle: (id: number) => {
      start();
      anchor = id;
      choose(chosen.get().symmetricDifference(new Set([id])));
    },
    /**
     * Also chooses everything between the card touched last and this one, instead of the range that ended elsewhere.
     * What nobody sees, because it is folded away or no hit of the search, stays as it is.
     */
    extendTo: (id: number, lines: readonly Line[]) => {
      start();
      const seen = new Set(cardsIn(lines));
      if (anchor === null || !seen.has(anchor)) anchor = id;
      if (among !== lines) before = null;
      among = lines;
      const now = chosen.get();
      before = (before ?? now).union(now.difference(seen));
      chosen.set(before.union(new Set(cardsBetween(lines, anchor, id))));
    },
    set: (ids: Iterable<number>) => {
      start();
      choose(new Set(ids));
    },
    /** Goes on with a choice that has ended without being meant to, unless one is busy with something else by now. */
    resume: (ids: ReadonlySet<number>) => {
      const place = router.place();
      if (place.key !== key || place.sheets.length > 0) return;
      choose(ids);
      router.openMode(SELECTION);
    },
    /** Also closes a sheet that lies above the selection. Done as soon as the history has left it. */
    end: async () => {
      const { sheets } = router.place();
      const at = sheets.findIndex(({ name }) => name === SELECTION);
      if (at < 0) return;
      const closed = new Promise((done) => addEventListener('popstate', done, { once: true }));
      router.closeSheet(sheets.length - at);
      await closed;
    },
  };
};
export type Choosing = ReturnType<typeof createChoosing>;

/**
 * Several cards for one action. Choosing is a step in the history like a sheet, so the back gesture ends it. A screen
 * that opens above takes the place of that step, and on return one goes on with the cards that are still there.
 */
export const useSelection = (rows: readonly CollectionRow[], isLoaded: boolean) => {
  const { isOpen } = useSheet(SELECTION);
  const again = useReturned<Bulk>('bulk');
  const [choosing] = useState(() => createChoosing(again ? new Set(again.ids) : NOTHING));
  const ids = useStore(choosing.chosen);
  useEffect(() => (isOpen ? holdUpdates() : undefined), [isOpen]);
  useEffect(
    () => comingBack.on(({ form, entered }) => form === 'bulk' && choosing.chosen.set(new Set((entered as Bulk).ids))),
    [choosing],
  );

  const [left, leave] = useKept('chosen', NOTHING);
  const onLeave = useEffectEvent(() => {
    if (isOpen) leave(choosing.chosen.get());
  });
  useEffect(() => () => onLeave(), []);
  useEffect(() => {
    if (!isLoaded || left.size === 0) return;
    leave(NOTHING);
    const staying = left.intersection(new Set(rows.map(({ id }) => id)));
    // The router is still busy with the way back.
    if (staying.size > 0) queueMicrotask(() => choosing.resume(staying));
  }, [isLoaded, left, leave, rows, choosing]);
  return { isChoosing: isOpen, chosen: isOpen ? ids : NOTHING, choosing };
};
