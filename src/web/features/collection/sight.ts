import type { Virtualizer } from '@tanstack/react-virtual';
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { router } from '../../app/router.ts';
import { isMoving, movePage, onScrolling, placeOf } from '../../ui/longList.ts';
import {
  type DrawnLine,
  firstInSight,
  type Item,
  isAmong,
  type Line,
  lineOf,
  linesBetween,
  type Spot,
  steadySpot,
} from './lines.ts';

/** What one is looking at. */
export interface Sight {
  /** This card if one can see it, otherwise the first one in sight. */
  look: (id: number | null) => Spot<number> | null;
  /** Where a list begins that takes the place of this one: at a card, or at a position of the page. */
  hold: () => Spot | number;
  /** Leaves it where it is while lines get another height. */
  stay: () => void;
}

export interface SightOptions {
  lines: readonly Line[];
  /** Another one as soon as someone wants to see other cards or another order. The same while only the data changes. */
  view: unknown;
  /** The place of the lines. Its scroll-margin tells how much of the window is covered above and below. */
  box: RefObject<HTMLElement | null>;
  virtualizer: Virtualizer<Window, Element>;
  /** The card the arrow keys lead to. */
  active: number | null;
  start: Spot | number;
  /** Of the list that is on screen. */
  sight: RefObject<Sight | null>;
}

const pixels = (length: string) => Number.parseFloat(length) || 0;
/** Unlike the inner width of the window it stays the same while someone enlarges the page with two fingers. */
const pageWidth = () => document.documentElement.clientWidth;

/** How long something is kept where it is once it is there and the list knows the place, and how long at most. */
const PICTURES = 4;
const MOST_PICTURES = 60;
/** Some browsers give a window that is turned its new height first, and the width that much later at most. */
const TURN_MS = 500;

/** What lists showed when one went on to another screen, by history entry. */
const left = new Map<string, readonly DrawnLine[]>();

/**
 * Keeps the active card in sight, and the cards one is looking at where they are while everything around them finds
 * another place: when details come or go, when the window gets another width, when another list takes over, and when
 * cards arrive from another device, also while one is on another screen.
 */
export const useSight = ({ lines, view, box, virtualizer, active, start, sight }: SightOptions): void => {
  const covered = () => pixels(getComputedStyle(box.current!).scrollMarginTop);
  /** The edges of what one can see with the page at `y`. */
  const edgesAt = (y: number, height: number) => ({
    top: y + covered(),
    bottom: y + height - pixels(getComputedStyle(box.current!).getPropertyValue('--totals')),
  });
  const startOf = (item: Item) => virtualizer.measurementsCache[lineOf(lines, item)]?.start;

  /** Before the new lines are measured, which already moves the page. */
  const wasAt = placeOf(virtualizer);
  const items = virtualizer.getVirtualItems();
  const lineAt = (index: number): DrawnLine => {
    const { start, end } = virtualizer.measurementsCache[index]!;
    return { line: lines[index]!, index, start, end };
  };
  const drawn = items.map(({ index }) => lineAt(index));
  /**
   * How much further up the lines are drawn than the list counts them: on an iPhone it does not move the page while a
   * finger is on the glass and shortly after, a tap included. Until then the page lags behind by the same.
   */
  const back = items.length > 0 ? drawn[0]!.start - items[0]!.start : 0;

  const look = (id: number | null, y = scrollY): Spot<number> | null => {
    const { top, bottom } = edgesAt(y, innerHeight);
    const at = lineOf(lines, id);
    if (at >= 0) {
      const { start, end } = lineAt(at);
      const middle = (start + end) / 2;
      if (middle > top && middle <= bottom) return { item: id!, below: start - top };
    }
    const isCards = (index: number) => lines[index]?.kind === 'cards';
    let first = virtualizer.getVirtualItemForOffset(top)?.index ?? 0;
    let last = first + 1;
    while (first > 0 && !isCards(first)) first--;
    while (last < lines.length - 1 && !(isCards(last) && lineAt(last).start > bottom)) last++;
    const around = lines.slice(first, last + 1).map((_, index) => lineAt(first + index));
    return firstInSight(around, top, bottom);
  };
  /** What to hold while other lines take the place of those that were drawn with the page at `y`. */
  const steady = (before: readonly DrawnLine[], y: number) =>
    steadySpot(linesBetween(before, y + covered(), y + innerHeight), y + covered(), startOf);

  /** What has to stay where it is. */
  const held = useRef<Spot | number | null>(start);
  /** Whether someone has set about scrolling since something was held. */
  const isPushed = useRef(false);
  /**
   * The window, where the page was in it, and the lines that were drawn. In a window of another size the browser moves
   * the page, and the list measures lines, before anybody tells of it.
   */
  const seen = useRef<{ width: number; height: number; y: number; drawn: readonly DrawnLine[]; since?: number }>(null);
  const hold = (): Spot | number => {
    if (held.current !== null) return held.current;
    const was = seen.current;
    if (!was || was.width === pageWidth()) {
      const y = placeOf(virtualizer);
      return (y > 0 && look(null, y)) || y;
    }
    // Something one has seen, and has room in the other window.
    const { top, bottom } = edgesAt(was.y, Math.min(was.height, innerHeight));
    return (was.y > 0 && firstInSight(was.drawn, top, bottom)) || was.y;
  };

  /** Tells whether it is there. For a while the page may be too short for that. */
  const correct = useEffectEvent(() => {
    const spot = held.current;
    if (spot === null || typeof spot === 'number') return true;
    const place = startOf(spot.item);
    if (place === undefined) return true;
    const top = box.current!.getBoundingClientRect().top + place - back - virtualizer.options.scrollMargin;
    const by = Math.round(top - covered() - spot.below);
    if (by !== 0) movePage(scrollY + back + by);
    return by === 0;
  });
  /** Whether the list knows where the page is. Until then it does not make up for lines of another height than expected. */
  const isHeard = useEffectEvent(() => Math.abs(scrollY + back - virtualizer.scrollOffset!) <= 1);
  /** Tells the list how high its lines are now. The browser does so as well, but Safari often some pictures later. */
  const measure = () => {
    for (const element of virtualizer.elementsCache.values()) {
      if (!element.isConnected) continue;
      const height = virtualizer.options.measureElement(element, undefined, virtualizer);
      virtualizer.resizeItem(virtualizer.indexFromElement(element), height);
    }
  };
  const frame = useRef(0);
  /** Keeps it there until it is there and the list knows the place, and a few pictures more. */
  const holdOn = useEffectEvent((spot: Spot | number | null) => {
    held.current = spot;
    isPushed.current = false;
    measure();
    let shown = 0;
    let still = 0;
    const next = () => {
      if (held.current === null) return;
      measure();
      const isThere = correct();
      // That may have replaced this list.
      if (held.current === null) return;
      shown++;
      still = isThere && isHeard() ? still + 1 : 0;
      if (still < PICTURES && shown < MOST_PICTURES) frame.current = requestAnimationFrame(next);
      else held.current = null;
    };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(next);
  });
  const stay = () => holdOn(hold());
  useImperativeHandle(sight, () => ({ look, hold, stay }));

  const [key] = useState(() => router.place().key);
  const [before] = useState(() => left.get(key));
  const begin = useEffectEvent(() => {
    // Only for this one. A list that takes its place later on begins where this one is then.
    left.delete(key);
    holdOn(typeof start === 'number' && before ? (steady(before, start) ?? start) : start);
  });
  const leave = useEffectEvent(() => {
    cancelAnimationFrame(frame.current);
    held.current = null;
    // A search without hits takes the list away as well, but nobody comes back to it then.
    if (router.place().key === key) left.delete(key);
    else left.set(key, drawn);
  });
  useLayoutEffect(() => {
    begin();
    return () => leave();
  }, []);
  useLayoutEffect(() => void correct());

  const last = useRef<Pick<SightOptions, 'active' | 'lines' | 'view'> & { drawn: readonly DrawnLine[] }>(null);
  useLayoutEffect(() => {
    const now = { active, lines, view, drawn };
    const was = last.current ?? now;
    last.current = now;
    if (was.active === active && was.lines === lines) return;
    const wasSeen = isAmong(linesBetween(was.drawn, wasAt + covered(), wasAt + innerHeight), was.active);
    const isDeleted = was.active !== null && lineOf(lines, was.active) < 0;
    if (was.active === active || isDeleted) {
      if (was.view !== view) {
        // Someone who asks for something else is led to its beginning.
        held.current = null;
        return;
      }
      if (held.current !== null) return;
      // While one scrolls nobody notices, and it would pull the page back. The arrow keys do need it.
      if (isMoving() && (isPushed.current || !wasSeen)) return;
      holdOn(steady(was.drawn, wasAt));
      correct();
      if (!isDeleted || !wasSeen) return;
    }
    const at = placeOf(virtualizer);
    let y = at;
    const line = virtualizer.measurementsCache[lineOf(lines, active)];
    if (line) {
      const top = line.start - covered();
      const bottom = line.end + pixels(getComputedStyle(box.current!).scrollMarginBottom) - innerHeight;
      y = Math.min(Math.max(y, bottom), top);
    }
    // The next card normally takes the place of the deleted one.
    if (isDeleted && y === at) return;
    movePage(y);
    // Other cards begin at the top.
    if (was.lines === lines || isDeleted) holdOn(look(active ?? was.active, y));
  });

  /** The first who tells of a window of another size may be anyone: the browser, a movement of the page, or new lines. */
  const see = useEffectEvent((y: number) => {
    const width = pageWidth();
    const was = seen.current;
    if (was && was.width !== width) stay();
    // The bars of the browser come and go while one scrolls. They only change the height.
    else if (was && was.height !== innerHeight) {
      was.since ??= performance.now();
      if (performance.now() - was.since < TURN_MS) return;
    }
    seen.current = { width, height: innerHeight, y, drawn };
  });
  useLayoutEffect(() => see(wasAt));
  useEffect(() => {
    const over = new AbortController();
    const { signal } = over;
    for (const type of ['scroll', 'resize']) addEventListener(type, () => see(scrollY), { signal, passive: true });
    // Whoever scrolls goes on to other cards.
    onScrolling(() => {
      held.current = null;
      isPushed.current = true;
    }, signal);
    return () => over.abort();
  }, []);
};
