import type { Virtualizer } from '@tanstack/react-virtual';
import { useCallback, useLayoutEffect, useState } from 'react';
import { router } from '../../app/router.ts';
import { useLongList } from '../../ui/longList.ts';
import { type Line, lineOf } from './lines.ts';
import { type SightOptions, useSight } from './sight.ts';

/** How far lines are drawn beyond the window, in heights of it. A quick flick would run into blank paper otherwise. */
const AHEAD = 1.5;
const BEHIND = 0.3;

export interface ListWindowOptions extends Omit<SightOptions, 'virtualizer' | 'start'> {
  heightOf: (line: Line) => number;
  /** For lines that turn out higher or lower than expected. */
  measure?: (element: Element, line: Line) => number;
}

/**
 * Only the lines near the window are drawn. Going back starts with the ones that were visible, and a list that takes the
 * place of another one with the cards one was looking at.
 */
export const useListWindow = ({ lines, view, box, heightOf, measure, active, sight }: ListWindowOptions) => {
  const [start] = useState(() => sight.current?.hold() ?? router.scrollOf(router.place()));
  const [margin, setMargin] = useState(0);
  const virtualizer: Virtualizer<Window, Element> = useLongList({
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
    initialOffset: () => {
      if (typeof start === 'number') return start;
      const above = lines.slice(0, Math.max(0, lineOf(lines, start.id)));
      return above.reduce((sum, line) => sum + heightOf(line), 0) - start.below;
    },
    initialRect: { width: innerWidth, height: innerHeight },
  });
  useLayoutEffect(() => setMargin(Math.round(box.current!.getBoundingClientRect().top + scrollY)));
  useSight({ lines, view, box, virtualizer, active, start, sight });

  return { virtualizer, margin };
};
