import { useEffect, useState } from 'react';
import { router, useSheet } from '../../app/router.ts';
import { createStore, useStore } from '../../app/store.ts';
import { comingBack, useReturned } from '../../app/unsaved.ts';
import { holdUpdates } from '../../app/update.ts';
import { dismissToast } from '../../ui/Toaster.tsx';
import { cardsBetween, type Line } from './lines.ts';

/** Name of the step in the history. */
export const SELECTION = 'auswahl';
const NOTHING: ReadonlySet<number> = new Set();

/** What a form for the chosen cards brings along when it is opened again. */
export interface Bulk {
  ids: readonly number[];
}

const createChoosing = (first: ReadonlySet<number>) => {
  const chosen = createStore(first);
  /** The card touched last. A range begins there. */
  let anchor: number | null = null;
  const start = () => {
    if (router.place().sheets.some(({ name }) => name === SELECTION)) return;
    // A message would lie on the bar with the actions.
    dismissToast();
    chosen.set(NOTHING);
    router.openSheet(SELECTION);
  };
  return {
    chosen,
    start,
    aim: (id: number) => {
      anchor = id;
    },
    toggle: (id: number) => {
      start();
      anchor = id;
      chosen.set(chosen.get().symmetricDifference(new Set([id])));
    },
    /** Also chooses everything between the card touched last and this one. */
    extendTo: (id: number, lines: readonly Line[]) => {
      start();
      chosen.set(chosen.get().union(new Set(cardsBetween(lines, anchor ?? id, id))));
    },
    set: (ids: Iterable<number>) => {
      start();
      chosen.set(new Set(ids));
    },
    /** Also closes a sheet that lies above the selection. */
    end: () => {
      const { sheets } = router.place();
      const at = sheets.findIndex(({ name }) => name === SELECTION);
      if (at >= 0) router.closeSheet(sheets.length - at);
    },
  };
};
export type Choosing = ReturnType<typeof createChoosing>;

/** Several cards for one action. Choosing is a step in the history like a sheet, so the back gesture ends it. */
export const useSelection = () => {
  const { isOpen } = useSheet(SELECTION);
  const again = useReturned<Bulk>('bulk');
  const [choosing] = useState(() => createChoosing(again ? new Set(again.ids) : NOTHING));
  const ids = useStore(choosing.chosen);
  useEffect(() => (isOpen ? holdUpdates() : undefined), [isOpen]);
  useEffect(
    () => comingBack.on(({ form, entered }) => form === 'bulk' && choosing.chosen.set(new Set((entered as Bulk).ids))),
    [choosing],
  );
  return { isChoosing: isOpen, chosen: isOpen ? ids : NOTHING, choosing };
};
