import { useCallback, useRef, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { messageOf } from '../../app/api.ts';
import { changeEntry, isDeleted, isStaying, toastWithUndo } from '../../app/changes.ts';
import { useOnLeave } from '../../app/screen.ts';
import { toast } from '../../ui/Toaster.tsx';

/** Milliseconds without another tap until the number is saved. */
const PAUSE = 600;

/**
 * The number of pieces of an entry. Every tap counts at once, and what comes out is saved together: a moment after the
 * last tap, when the page is left or when the app goes into the background.
 */
export const useQuantity = (row: Pick<CollectionRow, 'id' | 'quantity' | 'updatedAt'>) => {
  const { id, quantity: saved } = row;
  const [chosen, setChosen] = useState<number | null>(null);
  const waiting = useRef<{ quantity: number; seen: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const drop = useCallback(() => {
    clearTimeout(waiting.current?.timer);
    waiting.current = null;
    setChosen(null);
  }, []);
  const save = useCallback(() => {
    if (!waiting.current) return;
    const { quantity, seen } = waiting.current;
    drop();
    if (!isStaying(id)) return;
    changeEntry(id, { quantity, seen }).then(
      (result) => isDeleted(id) || toastWithUndo(`Stückzahl auf ${quantity} geändert`, result),
      (error: unknown) => isDeleted(id) || toast(messageOf(error), { kind: 'error' }),
    );
  }, [id, drop]);

  useOnLeave(save);

  const change = (quantity: number) => {
    // The number goes on from the entry as it was at the first tap, also when a refresh brings another one meanwhile.
    const seen = waiting.current?.seen ?? row.updatedAt;
    drop();
    if (quantity === saved) return;
    setChosen(quantity);
    waiting.current = { quantity, seen, timer: setTimeout(save, PAUSE) };
  };
  return { quantity: chosen ?? saved, change, save };
};
