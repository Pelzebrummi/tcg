import { useCallback, useEffect, useRef, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { messageOf } from '../../app/api.ts';
import { changeEntry, toastWithUndo } from '../../app/changes.ts';
import { toast } from '../../ui/Toaster.tsx';

/** Milliseconds without another tap until the number is saved. */
const PAUSE = 600;

/**
 * The number of pieces of an entry. Every tap counts at once, and what comes out is saved together: a moment after the
 * last tap, when the page is left or when the app goes into the background.
 */
export const useQuantity = ({ id, quantity: saved }: Pick<CollectionRow, 'id' | 'quantity'>) => {
  const [chosen, setChosen] = useState<number | null>(null);
  const waiting = useRef<{ quantity: number; timer: ReturnType<typeof setTimeout> } | null>(null);

  const drop = useCallback(() => {
    clearTimeout(waiting.current?.timer);
    waiting.current = null;
    setChosen(null);
  }, []);
  const save = useCallback(() => {
    if (!waiting.current) return;
    const { quantity } = waiting.current;
    drop();
    changeEntry(id, { quantity }).then(
      (result) => toastWithUndo(`Stückzahl auf ${quantity} geändert`, result),
      (error: unknown) => toast(messageOf(error), { kind: 'error' }),
    );
  }, [id, drop]);

  useEffect(() => {
    const leave = () => document.visibilityState === 'hidden' && save();
    document.addEventListener('visibilitychange', leave);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      save();
    };
  }, [save]);

  const change = (quantity: number) => {
    drop();
    if (quantity === saved) return;
    setChosen(quantity);
    waiting.current = { quantity, timer: setTimeout(save, PAUSE) };
  };
  return { quantity: chosen ?? saved, change, save, drop };
};
