import { type RefObject, useLayoutEffect } from 'react';
import { canGiveWay, type TableColumn } from './columns.ts';

/** Tick, name, and the chosen columns. */
const tracksOf = (columns: readonly TableColumn[], isTight: boolean): string => {
  const widths = columns.map(({ field }) =>
    isTight && canGiveWay(field) ? 'minmax(5.5rem, max-content)' : 'max-content',
  );
  return ['44px', 'minmax(16rem, 1fr)', ...widths].join(' ');
};

/**
 * Makes the columns as wide as their entries. Longer texts give way when that saves the table from scrolling sideways.
 * If it has to scroll anyway, nothing gives way. Details beside the table do not count, or the columns would jump when
 * a card is chosen.
 */
export const useTracks = (table: RefObject<HTMLTableElement | null>, columns: readonly TableColumn[]): void => {
  useLayoutEffect(() => {
    const element = table.current!;
    const room = element.closest('[data-room]')!;
    const fits = (isTight: boolean) => {
      element.style.setProperty('--columns', tracksOf(columns, isTight));
      return element.tBodies[0]!.scrollWidth <= room.clientWidth;
    };
    const adjust = () => {
      const parts = [...element.querySelectorAll('[data-sideways]')];
      const pushed = parts.map(({ scrollLeft }) => scrollLeft);
      fits(false) || fits(true) || fits(false);
      // While it was narrower for a moment, the browser has pushed the table back.
      for (const [at, part] of parts.entries()) part.scrollLeft = pushed[at]!;
    };
    adjust();
    const observer = new ResizeObserver(adjust);
    observer.observe(room);
    // The figures become narrower with their own font.
    let isGone = false;
    document.fonts?.ready.then(() => isGone || adjust());
    return () => {
      isGone = true;
      observer.disconnect();
    };
  }, [table, columns]);
};
