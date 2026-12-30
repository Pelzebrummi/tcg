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
import { movePage, placeOf } from '../../ui/longList.ts';
import { type DrawnLine, type Item, isAmong, type Line, lineOf, linesBetween, type Spot, steadySpot } from './lines.ts';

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

/** How long something is kept where it is. */
const PICTURES = 4;

/** What lists showed when one went on to another screen, by history entry. */
const left = new Map<string, readonly DrawnLine[]>();

/**
 * Keeps the active card in sight, and the cards one is looking at where they are while everything around them finds
 * another place: when details come or go, when the window gets another width, when another list takes over, and when
 * cards arrive from another device, also while one is on another screen.
 */
export const useSight = ({ lines, view, box, virtualizer, active, start, sight }: SightOptions): void => {
  const covered = () => pixels(getComputedStyle(box.current!).scrollMarginTop);
  const startOf = (item: Item) => virtualizer.measurementsCache[lineOf(lines, item)]?.start;

  /** Before the new lines are measured, which already moves the page. */
  const wasAt = placeOf(virtualizer);
  const items = virtualizer.getVirtualItems();
  const drawn = items.map(({ index }): DrawnLine => {
    const { start, end } = virtualizer.measurementsCache[index]!;
    return { line: lines[index]!, index, start, end };
  });
  /**
   * How much further up the lines are drawn than the list counts them: on an iPhone it does not move the page while a
   * finger is on the glass and shortly after, a tap included. Until then the page lags behind by the same.
   */
  const back = items.length > 0 ? drawn[0]!.start - items[0]!.start : 0;

  const look = (id: number | null, y = scrollY): Spot<number> | null => {
    const upper = y + covered();
    const lower = y + innerHeight - pixels(getComputedStyle(box.current!).getPropertyValue('--totals'));
    const first = virtualizer.getVirtualItemForOffset(upper)?.index ?? 0;
    const startAt = (index: number) => virtualizer.measurementsCache[index]!.start;
    const middleOf = (index: number) => (startAt(index) + virtualizer.measurementsCache[index]!.end) / 2;
    const firstBelow = (placeAt: (index: number) => number) =>
      lines.findIndex(({ kind }, index) => index >= first && kind === 'cards' && placeAt(index) > upper - 1);
    let at = lineOf(lines, id);
    const isSeen = at >= 0 && middleOf(at) > upper && middleOf(at) <= lower;
    if (!isSeen) {
      at = firstBelow(startAt);
      // In a low window there may be none that is not partly covered.
      if (at < 0 || middleOf(at) > lower) at = firstBelow(middleOf);
    }
    if (at < 0) at = lines.findLastIndex(({ kind }) => kind === 'cards');
    const line = lines[at];
    if (line?.kind !== 'cards') return null;
    return { item: isSeen ? id! : line.rows[0]!.id, below: virtualizer.measurementsCache[at]!.start - upper };
  };
  /** What to hold while other lines take the place of those that were drawn with the page at `y`. */
  const steady = (before: readonly DrawnLine[], y: number) =>
    steadySpot(linesBetween(before, y + covered(), y + innerHeight), y + covered(), startOf);

  /** What has to stay where it is. */
  const held = useRef<Spot | number | null>(start);
  const hold = () => {
    const y = placeOf(virtualizer);
    return held.current ?? ((y > 0 && look(null, y)) || y);
  };

  const correct = useEffectEvent(() => {
    const spot = held.current;
    if (spot === null || typeof spot === 'number') return;
    const place = startOf(spot.item);
    if (place === undefined) return;
    const top = box.current!.getBoundingClientRect().top + place - back - virtualizer.options.scrollMargin;
    const by = Math.round(top - covered() - spot.below);
    if (by !== 0) movePage(scrollY + back + by);
  });
  const frame = useRef(0);
  /** Keeps it there for a few pictures. Safari does not always tell with the first one that lines have got another height. */
  const holdOn = useEffectEvent((spot: Spot | number | null) => {
    held.current = spot;
    let shown = 0;
    const next = () => {
      correct();
      shown++;
      if (shown < PICTURES) frame.current = requestAnimationFrame(next);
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
    // A search without hits takes the list away as well, but nobody comes back to it then.
    if (router.place().key === key) left.delete(key);
    else left.set(key, drawn);
  });
  useLayoutEffect(() => {
    begin();
    return () => leave();
  }, []);
  useLayoutEffect(() => correct());

  const last = useRef<Pick<SightOptions, 'active' | 'lines' | 'view'> & { drawn: readonly DrawnLine[] }>(null);
  useLayoutEffect(() => {
    const now = { active, lines, view, drawn };
    const was = last.current ?? now;
    last.current = now;
    if (was.active === active && was.lines === lines) return;
    const wasSeen = isAmong(linesBetween(was.drawn, wasAt + covered(), wasAt + innerHeight), was.active);
    const isDeleted = was.active !== null && lineOf(lines, was.active) < 0;
    if (was.active === active || isDeleted) {
      if (was.view !== view || held.current !== null) return;
      // While one scrolls nobody notices, and a finger on the glass would pull the page back. The arrow keys do need it.
      if (virtualizer.isScrolling && !wasSeen) return;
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

  const width = useRef(innerWidth);
  const onResize = useEffectEvent(() => {
    // The bars of the browser come and go while one scrolls. They only change the height.
    if (width.current === innerWidth) return;
    width.current = innerWidth;
    stay();
  });
  useEffect(() => {
    const listen = () => onResize();
    addEventListener('resize', listen);
    return () => removeEventListener('resize', listen);
  }, []);
};
