/**
 * Leads back to the start of a list, for someone who has scrolled down and now looks for something else. The
 * scroll-margin-top of the list tells what covers the top of the window.
 */
export const startOver = (list: HTMLElement | null): void => {
  if (!list) return;
  const covered = Number.parseFloat(getComputedStyle(list).scrollMarginTop);
  if (list.getBoundingClientRect().top < covered) list.scrollIntoView();
};
