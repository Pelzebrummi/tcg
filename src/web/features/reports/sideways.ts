import { type RefObject, type UIEvent, useLayoutEffect, useState } from 'react';
import { remembered } from '../../app/memory.ts';
import { router } from '../../app/router.ts';

/** How far tables were scrolled sideways, by history entry. */
const kept = remembered<number>('sideways');

/**
 * For a table whose head, rows and totals scroll sideways on their own: one follows the other, and going back finds them
 * where they were. All of them carry `data-sideways` and get what this returns as `onScroll`. The name tells apart the
 * tables of one screen.
 */
export const useSideways = (table: RefObject<HTMLTableElement | null>, name: string) => {
  const [id] = useState(() => `${router.place().key}/${name}`);
  const move = (left: number) => {
    for (const part of table.current!.querySelectorAll('[data-sideways]')) part.scrollLeft = left;
    table.current!.toggleAttribute('data-moved', left > 0);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only for a table that has just come
  useLayoutEffect(() => move(kept.get(id) ?? 0), []);
  return ({ currentTarget: { scrollLeft } }: UIEvent) => {
    kept.set(id, scrollLeft);
    move(scrollLeft);
  };
};
