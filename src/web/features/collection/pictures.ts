import { useLayoutEffect, useState } from 'react';
import { useWide } from '../../app/screen.ts';

const GAP = 12;
/** Room at both ends of a line. */
const EDGE = 12;
/** As wide as a picture should be on the desktop at least. */
const COMFORTABLE = 138;

export interface PictureGrid {
  /** How many pictures stand next to each other. */
  perLine: number;
  /** How wide each of them is. */
  width: number;
}

/** Fits pictures into the given place. */
export const usePictureGrid = (place: HTMLElement | null): PictureGrid => {
  const wide = useWide();
  const [room, setRoom] = useState(innerWidth - 32);
  useLayoutEffect(() => {
    if (!place) return;
    const measure = () => setRoom(place.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(place);
    return () => observer.disconnect();
  }, [place]);
  const inside = room - 2 * EDGE + GAP;
  const perLine = wide ? Math.max(3, Math.floor(inside / (COMFORTABLE + GAP))) : 3;
  return { perLine, width: Math.max(60, Math.floor(inside / perLine) - GAP) };
};
