import { useEffect, useRef } from 'react';
import { usePlace } from '../../app/router.ts';
import type { SheetControl } from '../../ui/Sheet.tsx';
import type { AddRequest } from '../entry/draft.ts';
import { photoAfter, type WaitingPhoto } from './waiting.ts';

/** One page of the scan sheet. Without a photo it shows the list of all of them. */
export interface ScanPage {
  /** The photo. */
  id?: string;
  /** Leads away from what the recognition says. */
  page?: 'candidates' | 'search' | 'manual';
  /** The card the person picked for the photo. */
  card?: AddRequest;
  /** Took the place of another photo. */
  isNext?: boolean;
}

/**
 * Moves the sheet on when its photo has been confirmed or discarded, here or on another device: to the next photo when
 * someone works through several, else out of the way.
 */
export const useNextPhoto = (sheet: SheetControl<ScanPage>, photos: readonly WaitingPhoto[], goesOn: boolean): void => {
  const { sheets } = usePlace();
  /** The photos when the open one was still among them. */
  const before = useRef<string[]>([]);
  const isHandled = useRef(false);
  useEffect(() => {
    const now = photos.map(({ id }) => id);
    const pages = sheets.filter(({ name }) => name === 'scan').map(({ data }) => data as ScanPage);
    const id = pages.at(-1)?.id;
    const isDone = pages.length > 0 && (id === undefined ? now.length === 0 : !now.includes(id));
    if (!isDone) {
      before.current = now;
      isHandled.current = false;
      return;
    }
    // A question above the sheet closes first, and going back over several pages takes a moment.
    if (isHandled.current || sheets.at(-1)?.name !== 'scan') return;
    isHandled.current = true;
    const first = pages.findIndex((page) => page.id === id);
    const next = id !== undefined && photoAfter(id, before.current, now);
    // The router renders at once, which React does not allow in here.
    queueMicrotask(() => {
      if (next && (goesOn || first > 0)) sheet.exchange({ id: next, isNext: true }, pages.length - 1 - first);
      else sheet.close();
    });
  });
};
