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
  firstToHold,
  type Item,
  isAmong,
  itemsOf,
  type Line,
  lineOf,
  linesBetween,
  lineWith,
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
/**
 * How wide the page is laid out. The window itself gets narrower while someone enlarges the page with two fingers, and
 * wider while an open sheet takes the scroll bar away.
 */
const pageWidth = () => document.documentElement.offsetWidth;

/** How long something is kept where it is once it is there and the list knows the place, and how long at most. */
const PICTURES = 4;
const MOST_PICTURES = 60;
/** Some browsers give a window that is turned its new height first, and the width that much later at most. */
const TURN_MS = 500;

/** A window, how much of it the title bar covered, where the page was in it, and the lines that were drawn. */
interface Seen {
  width: number;
  height: number;
  covered: number;
  y: number;
  drawn: readonly DrawnLine[];
}

/** What one saw of lists when one went on to another screen, by history entry. */
const left = new Map<string, Seen>();

/**
 * Keeps the active card in sight, and the cards one is looking at where they are while everything around them finds
 * another place: when details come or go, when the window gets another width, when another list takes over, and when
 * cards arrive from another device, also while one is on another screen.
 */
export const useSight = ({ lines, view, box, virtualizer, active, start, sight }: SightOptions): void => {
  const covered = () => pixels(getComputedStyle(box.current!).scrollMarginTop);
  /** The edges of what one can see with the page at `y`. */
  const edgesAt = (y: number, height: number, above = covered()) => ({
    top: y + above,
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

  const { getItemKey } = virtualizer.options;
  const shown = useRef(getItemKey);
  useLayoutEffect(() => {
    shown.current = getItemKey;
  });
  /** React draws other lines in parts. In between these are still on screen, but the list already counts the others. */
  const isDrawing = () => virtualizer.options.getItemKey !== shown.current;
  /** All lines, or those the list knows for sure. */
  const linesNow = () => (isDrawing() ? drawn : lines.map((_, index) => lineAt(index)));
  const look = (id: number | null, y = scrollY): Spot<number> | null => {
    const { top, bottom } = edgesAt(y, innerHeight);
    const all = linesNow();
    const line = lineWith(all, id);
    const middle = line && (line.start + line.end) / 2;
    if (middle && middle > top && middle <= bottom) return { item: id!, below: line.start - top };
    return firstInSight(all, top, bottom);
  };
  /** What to hold while other lines take the place of those that were drawn with the page at `y`. */
  const steady = (before: readonly DrawnLine[], y: number) =>
    steadySpot(linesBetween(before, y + covered(), y + innerHeight), y + covered(), startOf);

  /** What has to stay where it is. */
  const held = useRef<Spot | number | null>(start);
  /** What was held last, and how far below the title bar it was in the end. */
  const kept = useRef<{ spot: Spot; at: number }>(null);
  /** Whether someone has set about scrolling since something was held. */
  const isPushed = useRef(false);
  /**
   * What one has seen last. In a window of another size the browser moves the page, and the list measures lines, before
   * anybody tells of it.
   */
  const seen = useRef<Seen>(null);
  /** What it was when the window got another height, as long as that may be the beginning of a turn. */
  const turning = useRef<{ from: Seen; until: number }>(null);
  const isTurning = () => turning.current !== null && performance.now() < turning.current.until;
  /** What to hold in a window that may have another size: the first thing one saw that has room in this one as well. */
  const spotIn = ({ width, height, covered, y, drawn }: Seen): Spot | number => {
    const { top, bottom } = edgesAt(y, Math.min(height, innerHeight), covered);
    // Whoever turns the phone there and back sees the same as before, also where the page is too short in between.
    const last = width === pageWidth() ? null : kept.current;
    const line = last && lineWith(drawn, last.spot.item);
    if (line && Math.abs(line.start - top - last.at) <= 1 && last.spot.below < bottom - top) return last.spot;
    return (y > 0 && firstToHold(drawn, top, bottom)) || y;
  };
  const hold = (): Spot | number => {
    if (held.current !== null) return held.current;
    const was = isTurning() ? turning.current!.from : seen.current;
    if (was && was.width !== pageWidth()) return spotIn(was);
    return spotIn({
      width: pageWidth(),
      height: innerHeight,
      covered: covered(),
      y: placeOf(virtualizer),
      drawn: linesNow(),
    });
  };

  /** How far below the title bar something is on screen. */
  const belowBar = (item: Item): number | undefined => {
    const place = startOf(item);
    if (place === undefined) return;
    return box.current!.getBoundingClientRect().top + place - back - virtualizer.options.scrollMargin - covered();
  };
  /** Tells whether it is there. For a while the page may be too short for that. */
  const correct = useEffectEvent(() => {
    const spot = held.current;
    if (spot === null || typeof spot === 'number') return true;
    const below = belowBar(spot.item);
    if (below === undefined) return true;
    const off = below - spot.below;
    // The page only stands at whole pixels of the screen. In a page made smaller these are larger than its own.
    if (Math.abs(off) < 1 / Math.min(1, devicePixelRatio)) return true;
    movePage(scrollY + back + Math.round(off));
    return false;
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
  const letGo = useEffectEvent(() => {
    const spot = held.current;
    const at = spot === null || typeof spot === 'number' ? undefined : belowBar(spot.item);
    if (at !== undefined) kept.current = { spot: spot as Spot, at };
    held.current = null;
    // The page may be too short for where it was sent to.
    see(scrollY);
  });
  const frame = useRef(0);
  /** Keeps it there until it is there and the list knows the place, and a few pictures more. */
  const holdOn = useEffectEvent((spot: Spot | number | null) => {
    held.current = spot;
    isPushed.current = false;
    if (!isDrawing()) measure();
    let count = 0;
    let still = 0;
    const next = () => {
      if (held.current === null) return;
      count++;
      if (!isDrawing()) {
        measure();
        const isThere = correct();
        // That may have replaced this list.
        if (held.current === null) return;
        still = isThere && isHeard() ? still + 1 : 0;
      }
      if (still < PICTURES && count < MOST_PICTURES) frame.current = requestAnimationFrame(next);
      else letGo();
    };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(next);
  });
  const stay = () => holdOn(hold());
  useImperativeHandle(sight, () => ({ look, hold, stay }));

  const [key] = useState(() => router.place().key);
  const [before] = useState(() => left.get(key));
  /** Where the list was when one left it. Since then cards may have come or gone, and the window may have been turned. */
  const spotBefore = (y: number, { drawn, ...was }: Seen) => {
    if (was.width === pageWidth()) return steady(drawn, y) ?? y;
    const isThere = ({ line }: DrawnLine) => startOf(itemsOf(line)[0]!) !== undefined;
    return spotIn({ ...was, y, drawn: drawn.filter(isThere) });
  };
  const begin = useEffectEvent(() => {
    // Only for this one. A list that takes its place later on begins where this one is then.
    left.delete(key);
    holdOn(typeof start === 'number' && before ? spotBefore(start, before) : start);
  });
  const leave = useEffectEvent(() => {
    cancelAnimationFrame(frame.current);
    held.current = null;
    // A search without hits takes the list away as well, but nobody comes back to it then.
    if (router.place().key === key || !seen.current) left.delete(key);
    else left.set(key, seen.current);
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
      // What is held may be the card that has gone.
      const isHeld = typeof held.current === 'number' || (held.current && startOf(held.current.item) !== undefined);
      if (isHeld) return;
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
    // This list may have gone.
    if (!box.current) return;
    const now = { width: pageWidth(), height: innerHeight, covered: covered(), y, drawn };
    const from = seen.current ?? now;
    if (from.width !== now.width) stay();
    // Or only the bars of the browser have come or gone while one scrolls.
    else if (from.height !== now.height) turning.current = { from, until: performance.now() + TURN_MS };
    seen.current = now;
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
