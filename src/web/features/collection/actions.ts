import { useEffect, useMemo, useRef, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { cardsText } from '#shared/counts.ts';
import { cardName } from '#shared/names.ts';
import { messageOf } from '../../app/api.ts';
import { changeEntry, isDeleted, removeEntries, toastWithUndo } from '../../app/changes.ts';
import { toast } from '../../ui/Toaster.tsx';
import { inParts } from './bulk.ts';

/** What can be done with cards right where they are listed. */
export interface CardActions {
  /** Chooses the card, or no longer. */
  toggle: (id: number) => void;
  addOne: (row: CollectionRow) => void;
  remove: (rows: readonly CollectionRow[]) => void;
}

const sayError = (error: unknown) => toast(messageOf(error), { kind: 'error' });

const addOne = ({ id, quantity, ...card }: CollectionRow): void => {
  changeEntry(id, { quantity: quantity + 1 }).then(
    (result) => isDeleted(id) || toastWithUndo(`Jetzt ${quantity + 1} × ${cardName(card)}`, result),
    (error: unknown) => isDeleted(id) || sayError(error),
  );
};

const NONE: ReadonlySet<number> = new Set();

/** The collection without the entries that are being deleted. They come back if the server refuses. */
export const useRemoval = (rows: readonly CollectionRow[]) => {
  const [leaving, setLeaving] = useState(NONE);
  const staying = useMemo(
    () => (leaving.size === 0 ? rows : rows.filter(({ id }) => !leaving.has(id))),
    [rows, leaving],
  );
  /** Tells whether they are really gone. */
  const remove = async (gone: readonly CollectionRow[]): Promise<boolean> => {
    const ids = new Set(gone.map(({ id }) => id));
    setLeaving((now) => now.union(ids));
    try {
      const results = await inParts([...ids], removeEntries);
      const pieces = gone.reduce((sum, { quantity }) => sum + quantity, 0);
      toastWithUndo(gone.length === 1 ? `${cardName(gone[0]!)} gelöscht` : `${cardsText(pieces)} gelöscht`, ...results);
      return true;
    } catch (error) {
      sayError(error);
      return false;
    } finally {
      setLeaving((now) => now.difference(ids));
    }
  };
  return [staying, remove] as const;
};

/** The same functions as long as the screen is open, so that a change does not draw every row again. */
export const useCardActions = (
  toggle: CardActions['toggle'],
  remove: (rows: readonly CollectionRow[]) => void,
): CardActions => {
  const latest = useRef(remove);
  useEffect(() => {
    latest.current = remove;
  });
  return useMemo(() => ({ toggle, addOne, remove: (rows) => latest.current(rows) }), [toggle]);
};
