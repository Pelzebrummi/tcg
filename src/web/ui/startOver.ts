import { useLayoutEffect, useRef } from 'react';
import { atRest, movePage } from './longList.ts';

/**
 * Leads back to the start of a list, for someone who has scrolled down and now looks for something else. The
 * scroll-margin-top of the list tells what covers the top of the window. `held` is how much further up the list is drawn
 * than the long list around it counts.
 *
 * On some iPhones a page that still glides from a flick goes on in spite of it, and a busy one tells too late that it
 * glides at all. So once the page stands still this looks again whether it is at the start, `looks` times at most.
 */
export const startOver = (list: HTMLElement | null, held = 0, looks = 2): void => {
  if (!list) return;
  // The head of a table stays below the pointer that has sorted it: a second click turns the order around.
  const head = list.querySelector('thead:hover');
  const start = head?.closest('table') ?? list;
  const covered = head?.getBoundingClientRect().top ?? (Number.parseFloat(getComputedStyle(list).scrollMarginTop) || 0);
  const { top } = start.getBoundingClientRect();
  if (top >= covered) return;
  movePage(scrollY + top - covered + held);
  if (looks > 0) atRest(() => startOver(list, 0, looks - 1));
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
