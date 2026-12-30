import { useLayoutEffect, useRef } from 'react';
import { movePage } from './longList.ts';

/**
 * Leads back to the start of a list, for someone who has scrolled down and now looks for something else. The
 * scroll-margin-top of the list tells what covers the top of the window.
 */
export const startOver = (list: HTMLElement | null): void => {
  if (!list) return;
  const covered = Number.parseFloat(getComputedStyle(list).scrollMarginTop) || 0;
  const { top } = list.getBoundingClientRect();
  if (top < covered) movePage(scrollY + top - covered);
};

/** The same as soon as a list shows other cards or another order. `shown` stands for both. */
export const useStartOver = (list: HTMLElement | null, shown: unknown): void => {
  const last = useRef(shown);
  useLayoutEffect(() => {
    if (last.current === shown || !list) return;
    last.current = shown;
    startOver(list);
  }, [shown, list]);
};
