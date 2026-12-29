import type { MouseEvent } from 'react';
import type { CollectionRow } from '#shared/card.ts';

/** Which keys were held during a click. */
export type Keys = Pick<globalThis.MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>;

/** What clicks on a card do, in the table and on its picture. */
export interface RowActions {
  /** A click on the card: its details, with the shift key a range, with Ctrl or Cmd one more. */
  press: (row: CollectionRow, keys: Keys) => void;
  /** A click on its check box. */
  tick: (row: CollectionRow, keys?: Keys) => void;
  open: (row: CollectionRow) => void;
}

/** For the link of a card: with Ctrl or Cmd the browser opens a tab as usual, everything else is up to the card. */
export const pressLink = (event: MouseEvent, row: CollectionRow, { press }: RowActions): void => {
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  press(row, event);
};
