import { type RefObject, useEffect } from 'react';

/** The keyboard and what iOS moves for it have come to rest. */
const SETTLED = 100;

/**
 * Lifts a bar at the bottom of the screen above the keyboard while one of its fields has the focus. Up to version 26
 * iOS itself moves the whole page until the field can be seen, then nothing is left to do here. Since version 27 it
 * leaves the bar behind the keyboard.
 */
export const useAboveKeyboard = (bar: RefObject<HTMLElement | null>): void => {
  useEffect(() => {
    const view = window.visualViewport;
    const element = bar.current;
    if (!view || !element) return;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const lift = () => {
      const isTyping = element.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement;
      // Where the bar stands without being lifted, against the lower end of what can be seen.
      const covered = element.offsetTop + element.offsetHeight - (view.offsetTop + view.height);
      const isFixed = getComputedStyle(element).position === 'fixed' && view.scale === 1;
      element.style.translate = isTyping && isFixed && covered > 0 ? `0 ${-Math.ceil(covered)}px` : '';
    };
    const watch = () => {
      clearTimeout(waiting);
      waiting = setTimeout(lift, SETTLED);
    };
    element.addEventListener('focusin', watch);
    element.addEventListener('focusout', watch);
    view.addEventListener('resize', watch);
    view.addEventListener('scroll', watch);
    return () => {
      clearTimeout(waiting);
      element.removeEventListener('focusin', watch);
      element.removeEventListener('focusout', watch);
      view.removeEventListener('resize', watch);
      view.removeEventListener('scroll', watch);
    };
  }, [bar]);
};
