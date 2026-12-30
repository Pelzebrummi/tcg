/** Brings into view what a tap has opened: nearest means no further than it takes, and not at all when it fits already. */
export const bringIntoView = (element: Element, block: 'nearest' | 'start' = 'nearest'): void => {
  const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  element.scrollIntoView({ block, behavior: isCalm ? 'auto' : 'smooth' });
};
