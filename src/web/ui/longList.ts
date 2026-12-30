import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect } from 'react';

/** The long lists on screen. */
const lists = new Set<{ scrollToOffset: (top: number) => void }>();

/** A list in the scrolling page of which only the lines near the window exist. */
export const useLongList: typeof useWindowVirtualizer = (options) => {
  const list = useWindowVirtualizer(options);
  useLayoutEffect(() => {
    lists.add(list);
    return () => void lists.delete(list);
  }, [list]);
  return list;
};

/**
 * Moves the page while a long list changes. Lines that turn out higher than expected make the list move the page as
 * well, and it hears of any other movement only with the next picture. Until then it would go back to the old place.
 */
export const movePage = (top: number): void => {
  if (lists.size === 0) scrollTo(0, top);
  for (const list of lists) list.scrollToOffset(top);
};
