import { useSyncExternalStore } from 'react';

const letterSize = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

/** Nothing tells about larger letters. But what is measured in them grows. */
const follow = (listener: () => void) => {
  const measure = document.body.appendChild(document.createElement('div'));
  measure.style.cssText = 'position: fixed; width: 1rem';
  const observer = new ResizeObserver(listener);
  observer.observe(measure);
  return () => {
    observer.disconnect();
    measure.remove();
  };
};

/** In pixels: 15 on the desktop, more on an iPad and in a browser that enlarges nothing but text. */
export const useLetterSize = (): number => useSyncExternalStore(follow, letterSize);
