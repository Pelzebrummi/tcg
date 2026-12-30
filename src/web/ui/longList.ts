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

/** Keys that move the page. The arrow keys lead to the next card, and the page only follows. */
const SCROLL_KEYS = ['PageUp', 'PageDown', 'Home', 'End'];
/** How much later than the key a busy page may begin to move. */
const KEY_MS = 500;
let pressedAt = Number.NEGATIVE_INFINITY;

/** Whether the page moves, has just done so or is about to. After a flick it does so by itself. */
export const isMoving = (): boolean =>
  performance.now() - pressedAt < KEY_MS || [...lists].some(({ isScrolling }) => isScrolling);

/** Calls `tell` whenever someone sets about scrolling. */
export const onScrolling = (tell: () => void, signal: AbortSignal): void => {
  for (const type of ['touchmove', 'wheel']) addEventListener(type, () => tell(), { signal, passive: true });
  addEventListener('keydown', ({ key }: KeyboardEvent) => SCROLL_KEYS.includes(key) && tell(), { signal });
  // Beside the page there is only its scroll bar.
  const isOnBar = ({ clientX }: MouseEvent) => clientX >= document.documentElement.clientWidth;
  addEventListener('mousedown', (event: MouseEvent) => isOnBar(event) && tell(), { signal });
};

/** Calls `look` as soon as the page stands still. Someone who scrolls on by then stays where they are. */
export const atRest = (look: () => void): void => {
  const over = new AbortController();
  const { signal } = over;
  const timer = setInterval(() => {
    if (isMoving()) return;
    over.abort();
    look();
  }, 50);
  signal.addEventListener('abort', () => clearInterval(timer));
  addEventListener('touchstart', () => over.abort(), { signal, passive: true });
  onScrolling(() => over.abort(), signal);
};

/** Where the page has been sent to since the last picture. */
let sentTo: number | null = null;

/**
 * Moves the page while a long list changes. Lines that turn out higher than expected make the list move the page as
 * well, and it hears of any other movement only with the next picture. Until then it would go back to the old place.
 */
export const movePage = (top: number, onSettled?: () => void): void => {
  sentTo = top;
  requestAnimationFrame(() => {
    sentTo = null;
  });
  if (lists.size === 0) scrollTo(0, top);
  for (const list of lists) list.scrollToOffset(top, onSettled ? { onSettled } : {});
};

const ENDS: Record<string, () => number> = {
  Home: () => 0,
  End: () => document.documentElement.scrollHeight - innerHeight,
};
/** There these keys move the cursor. */
const isField = (target: EventTarget | null) =>
  target instanceof Element && target.matches('input:not([type=checkbox], [type=radio]), select, textarea');
addEventListener('keydown', ({ key, target, defaultPrevented }: KeyboardEvent) => {
  if (!SCROLL_KEYS.includes(key) || defaultPrevented || isField(target)) return;
  pressedAt = performance.now();
  const end = ENDS[key];
  if (!end || lists.size === 0) return;
  // The page moves to where its end is now. Lines that turn out higher than expected on the way there shift it a little,
  // so the rest follows once the page stands still. What has only been loaded at the end is not skipped.
  const from = scrollY;
  atRest(() => {
    if (scrollY !== from && Math.abs(end() - scrollY) < innerHeight) movePage(end());
  });
});

/**
 * Where the page was in the last picture, unless it has been sent elsewhere since. The page itself does not tell: as
 * soon as something gets another place, some browsers move it as well.
 */
export const placeOf = (list: { scrollOffset: number | null }): number => sentTo ?? list.scrollOffset ?? scrollY;
