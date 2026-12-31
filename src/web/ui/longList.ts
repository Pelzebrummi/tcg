import { useWindowVirtualizer, type Virtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect } from 'react';
import { beforeSaving, remembered } from '../app/memory.ts';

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

/**
 * Heights that lines of a list have had on screen, so that going back or a reload finds everything where it was. Their
 * keys begin with the width of the window. Dragging its edge leaves behind those of many widths, and all the others are
 * not worth keeping.
 */
export const rememberHeights = (name: string): Map<string, number> => {
  const heights = remembered<number>(name);
  beforeSaving.on(() => {
    for (const key of heights.keys()) if (!key.startsWith(`${innerWidth} `)) heights.delete(key);
  });
  return heights;
};

/** Keys that move the page. The arrow keys lead to the next card, and the page only follows. */
const SCROLL_KEYS = ['PageUp', 'PageDown', 'Home', 'End'];
/** A press on the wheel of the mouse or on the scroll bar, which is all there is to the right of the page. */
const isGrip = ({ button, clientX }: MouseEvent) => button === 1 || clientX >= document.documentElement.clientWidth;
/** How much later than such a key or press a busy page may begin to move. */
const BEGIN_MS = 500;
let pressedAt = Number.NEGATIVE_INFINITY;

/** Whether the page moves, has just done so or is about to. After a flick it does so by itself. */
export const isMoving = (): boolean =>
  performance.now() - pressedAt < BEGIN_MS || [...lists].some(({ isScrolling }) => isScrolling);

/** A tap on the tab one is on, which leads back to the start. */
const isTab = ({ target }: MouseEvent) => target instanceof Element && target.closest('nav') !== null;

/** Calls `tell` whenever someone sets about scrolling. */
export const onScrolling = (tell: () => void, signal: AbortSignal): void => {
  for (const type of ['touchmove', 'wheel']) addEventListener(type, () => tell(), { signal, passive: true });
  addEventListener('keydown', ({ key }: KeyboardEvent) => SCROLL_KEYS.includes(key) && tell(), { signal });
  addEventListener('mousedown', (event: MouseEvent) => isGrip(event) && tell(), { signal });
  // Before the page moves.
  addEventListener('click', (event: MouseEvent) => isTab(event) && tell(), { signal, capture: true });
};

/** The page stands still when it is at the same place in so many pictures. Browsers tell late of a movement. */
const STILL_PICTURES = 5;

/** Calls `look` as soon as the page stands still. Someone who does something else by then stays where that leads. */
export const atRest = (look: () => void): void => {
  const over = new AbortController();
  const { signal } = over;
  let place = scrollY;
  let still = 0;
  const next = () => {
    if (signal.aborted) return;
    still = scrollY === place && !isMoving() ? still + 1 : 0;
    place = scrollY;
    if (still < STILL_PICTURES) {
      requestAnimationFrame(next);
      return;
    }
    over.abort();
    look();
  };
  requestAnimationFrame(next);
  for (const type of ['touchstart', 'touchmove', 'wheel', 'mousedown', 'keydown', 'popstate'])
    addEventListener(type, () => over.abort(), { signal, passive: true });
};

/** Where the page has been sent to since the last picture. */
let sentTo: number | null = null;
let moves = 0;
/** How often the page has been moved so far while a list changed. */
export const movesOfPage = (): number => moves;

/**
 * Moves the page while a long list changes. Lines that turn out higher than expected make the list move the page as
 * well, and it hears of any other movement only with the next picture. Until then it would go back to the old place.
 */
export const movePage = (top: number): void => {
  moves++;
  sentTo = top;
  requestAnimationFrame(() => {
    sentTo = null;
  });
  if (lists.size === 0) scrollTo(0, top);
  for (const list of lists) list.scrollToOffset(top);
};

addEventListener('mousedown', (event: MouseEvent) => {
  if (isGrip(event)) pressedAt = performance.now();
});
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
