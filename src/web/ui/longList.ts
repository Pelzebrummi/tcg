import { useWindowVirtualizer, type Virtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect } from 'react';

/** The long lists on screen. */
const lists = new Set<Pick<Virtualizer<Window, Element>, 'isScrolling' | 'scrollToOffset'>>();

/** A list in the scrolling page of which only the lines near the window exist. */
export const useLongList: typeof useWindowVirtualizer = (options) => {
  const list = useWindowVirtualizer(options);
  useLayoutEffect(() => {
    lists.add(list);
    return () => void lists.delete(list);
  }, [list]);
  return list;
};

/** Calls `look` as soon as the page stands still. Someone who scrolls on by then stays where they are. */
const atRest = (list: { isScrolling: boolean }, look: () => void) => {
  const over = new AbortController();
  const { signal } = over;
  const timer = setInterval(() => {
    if (list.isScrolling) return;
    over.abort();
    look();
  }, 50);
  signal.addEventListener('abort', () => clearInterval(timer));
  for (const type of ['touchstart', 'wheel']) addEventListener(type, () => over.abort(), { signal, passive: true });
};

/** Where the page has been sent to since the last picture. */
let sentTo: number | null = null;

/**
 * Moves the page while a long list changes. Lines that turn out higher than expected make the list move the page as
 * well, and it hears of any other movement only with the next picture. Until then it would go back to the old place.
 *
 * A page that still glides from a flick may end up elsewhere: on some iPhones the glide goes on in spite of it.
 * `afterGlide` is the moment to look where it is.
 */
export const movePage = (top: number, afterGlide?: () => void): void => {
  sentTo = top;
  requestAnimationFrame(() => {
    sentTo = null;
  });
  if (lists.size === 0) scrollTo(0, top);
  for (const list of lists) {
    const look = list.isScrolling && afterGlide;
    list.scrollToOffset(top, look ? { onSettled: () => atRest(list, look) } : {});
  }
};

/**
 * Where the page was in the last picture, unless it has been sent elsewhere since. The page itself does not tell: as
 * soon as something gets another place, some browsers move it as well.
 */
export const placeOf = (list: { scrollOffset: number | null }): number => sentTo ?? list.scrollOffset ?? scrollY;
