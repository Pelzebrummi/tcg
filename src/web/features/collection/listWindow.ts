import { useWindowVirtualizer, type Virtualizer } from '@tanstack/react-virtual';
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { router } from '../../app/router.ts';
import type { Line } from './lines.ts';

/** How far lines are drawn beyond the window, in heights of it. A quick flick would run into blank paper otherwise. */
const AHEAD = 1.5;
const BEHIND = 0.3;

export interface ListWindowOptions {
  lines: readonly Line[];
  /** The place of the lines. Its scroll-margin-top tells how much of the window is covered by what is pinned there. */
  box: RefObject<HTMLElement | null>;
  heightOf: (line: Line) => number;
  /** For lines that turn out higher or lower than expected. */
  measure?: (element: Element, line: Line) => number;
  /** The card the arrow keys lead to. */
  active: number | null;
}

/** Only the lines near the window are drawn. Going back starts with the ones that were visible. */
export const useListWindow = ({ lines, box, heightOf, measure, active }: ListWindowOptions) => {
  const [margin, setMargin] = useState(0);
  const virtualizer: Virtualizer<Window, Element> = useWindowVirtualizer({
    count: lines.length,
    getItemKey: useCallback((index: number) => lines[index]!.key, [lines]),
    estimateSize: (index) => heightOf(lines[index]!),
    ...(measure && {
      measureElement: (element, _entry, { indexFromElement }) => measure(element, lines[indexFromElement(element)]!),
    }),
    rangeExtractor: ({ startIndex, endIndex, count }) => {
      const { measurementsCache: all, scrollDirection } = virtualizer;
      const [above, below] = scrollDirection === 'backward' ? [AHEAD, BEHIND] : [BEHIND, AHEAD];
      const top = all[startIndex]!.start - above * innerHeight;
      const bottom = all[endIndex]!.end + below * innerHeight;
      let first = startIndex;
      while (first > 0 && all[first - 1]!.end > top) first--;
      let end = endIndex + 1;
      while (end < count && all[end]!.start < bottom) end++;
      return Array.from({ length: end - first }, (_, at) => first + at);
    },
    scrollMargin: margin,
    initialOffset: () => router.scrollOf(router.place()),
    initialRect: { width: innerWidth, height: innerHeight },
  });
  useLayoutEffect(() => setMargin(Math.round(box.current!.getBoundingClientRect().top + scrollY)));

  const last = useRef(active);
  useLayoutEffect(() => {
    if (last.current === active) return;
    last.current = active;
    const index = lines.findIndex((line) => line.kind === 'cards' && line.rows.some(({ id }) => id === active));
    const line = virtualizer.measurementsCache[index];
    if (!line) return;
    const top = line.start - Number.parseFloat(getComputedStyle(box.current!).scrollMarginTop);
    const bottom = line.end + Number.parseFloat(getComputedStyle(box.current!).scrollMarginBottom) - innerHeight;
    if (scrollY > top) window.scrollTo(0, top);
    else if (scrollY < bottom) window.scrollTo(0, bottom);
  }, [active, lines, virtualizer, box]);

  return { virtualizer, margin };
};
