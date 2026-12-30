import type { Virtualizer } from '@tanstack/react-virtual';
import { type RefObject, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { type Drawn, type Line, lineOf, type Spot, steadyCard } from './lines.ts';

/** What one is looking at. */
export interface Sight {
  /** This card if one can see it, otherwise the first one in sight. */
  look: (id: number | null) => Spot | null;
  /** Where a list begins that takes the place of this one: at a card, or at a position of the page. */
  hold: () => Spot | number;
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
 * Keeps the active card in sight, and the cards one is looking at where they are while everything around them finds
 * another place: when details come or go, when the window gets another width, when another list takes over, and when
 * cards arrive from another device.
 */
export const useSight = ({ lines, view, box, virtualizer, active, start, sight }: SightOptions): void => {
  const covered = () => pixels(getComputedStyle(box.current!).scrollMarginTop);

  const look = (id: number | null, y = scrollY): Spot | null => {
    const upper = y + covered();
    const lower = y + innerHeight - pixels(getComputedStyle(box.current!).getPropertyValue('--totals'));
    const first = virtualizer.getVirtualItemForOffset(upper)?.index ?? 0;
    const isBelow = (index: number, edge: number) => {
      const line = virtualizer.measurementsCache[index]!;
      return (line.start + line.end) / 2 > edge;
    };
    let at = lineOf(lines, id);
    const isSeen = at >= 0 && isBelow(at, upper) && !isBelow(at, lower);
    if (!isSeen) at = lines.findIndex(({ kind }, index) => index >= first && kind === 'cards' && isBelow(index, upper));
    if (at < 0) at = lines.findLastIndex(({ kind }) => kind === 'cards');
    const line = lines[at];
    if (line?.kind !== 'cards') return null;
    return { id: isSeen ? id! : line.rows[0]!.id, below: virtualizer.measurementsCache[at]!.start - upper };
  };

  /** Where the page was in the last picture. As soon as something gets another place, some browsers move it as well. */
  const seenAt = () => virtualizer.scrollOffset ?? scrollY;

  /** What has to stay where it is. */
  const held = useRef<Spot | number | null>(start);
  const hold = () => held.current ?? ((seenAt() > 0 && look(null, seenAt())) || seenAt());
  useImperativeHandle(sight, () => ({ look, hold }));

  const correct = useEffectEvent(() => {
    const spot = held.current;
    if (spot === null || typeof spot === 'number') return;
    const line = virtualizer.measurementsCache[lineOf(lines, spot.id)];
    if (!line) return;
    const top = box.current!.getBoundingClientRect().top + line.start - virtualizer.options.scrollMargin;
    window.scrollBy(0, Math.round(top - covered() - spot.below));
  });
  const frame = useRef(0);
  /** Keeps it there until the next picture. Then everything has its size. */
  const holdOn = useEffectEvent((spot: Spot | number | null) => {
    held.current = spot;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => {
        correct();
        held.current = null;
      });
    });
  });
  useLayoutEffect(() => {
    holdOn(start);
    return () => cancelAnimationFrame(frame.current);
  }, [start]);
  useLayoutEffect(() => correct());

  const last = useRef<Drawn & { active: number | null; view: unknown }>(null);
  /** Before the new lines are measured, which already moves the page. */
  const wasAt = seenAt();
  useLayoutEffect(() => {
    const drawn = { active, lines, view, measures: virtualizer.measurementsCache };
    const before = last.current ?? drawn;
    last.current = drawn;
    if (before.active === active) {
      // While one scrolls nobody notices, and a finger on the glass would pull the page back.
      if (before.lines === lines || before.view !== view || held.current !== null || virtualizer.isScrolling) return;
      holdOn(steadyCard(before, drawn, wasAt + covered(), wasAt + innerHeight));
      correct();
      return;
    }
    let y = seenAt();
    const line = virtualizer.measurementsCache[lineOf(lines, active)];
    if (line) {
      const top = line.start - covered();
      const bottom = line.end + pixels(getComputedStyle(box.current!).scrollMarginBottom) - innerHeight;
      y = Math.min(Math.max(y, bottom), top);
    }
    window.scrollTo(0, y);
    // Other cards begin at the top.
    if (before.lines === lines) holdOn(look(active ?? before.active, y));
  });

  const width = useRef(innerWidth);
  const onResize = useEffectEvent(() => {
    // The bars of the browser come and go while one scrolls. They only change the height.
    if (width.current === innerWidth) return;
    width.current = innerWidth;
    holdOn(hold());
  });
  useEffect(() => {
    const listen = () => onResize();
    addEventListener('resize', listen);
    return () => removeEventListener('resize', listen);
  }, []);
};
