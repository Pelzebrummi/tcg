import { useEffect } from 'react';
import { router } from './router.ts';

/** Two taps this close in time and place are one gesture. */
const QUICK_MS = 500;
const NEAR_PX = 30;

/**
 * The second of two quick taps does not count when a sheet, a page or a question has opened or closed since the first
 * one. It was not meant for what is under the finger now, for example the button that adds a card. A report that only
 * writes a change into its address is still the same screen.
 */
export const useSecondTapGuard = (): void =>
  useEffect(() => {
    const never = { at: Number.NEGATIVE_INFINITY, x: 0, y: 0, place: router.place() };
    let last = never;
    let isMistake = false;
    const onDown = ({ timeStamp: at, clientX: x, clientY: y }: PointerEvent) => {
      const place = router.place();
      const isSecond = at - last.at < QUICK_MS && Math.hypot(x - last.x, y - last.y) < NEAR_PX;
      isMistake = isSecond && (place.key !== last.place.key || place.sheets !== last.place.sheets);
      last = { at, x, y, place };
    };
    const onClick = (event: MouseEvent) => {
      if (!isMistake) return;
      isMistake = false;
      event.preventDefault();
      event.stopPropagation();
    };
    // Who has typed something in between knows where they are.
    const onInput = () => {
      last = never;
    };
    addEventListener('input', onInput, true);
    addEventListener('pointerdown', onDown, true);
    addEventListener('click', onClick, true);
    return () => {
      removeEventListener('input', onInput, true);
      removeEventListener('pointerdown', onDown, true);
      removeEventListener('click', onClick, true);
    };
  }, []);
