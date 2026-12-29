import { grab, MOST, type Point, settle, type View, WHOLE } from './zoom.ts';

/** Pixels a finger may slip while it taps. */
const SLIP = 8;
/** How much a double tap enlarges. */
const CLOSER = 2.5;

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Lets fingers, mouse and wheel enlarge and move the picture in the middle of the room. The whole picture can be pulled
 * down to close it, which a tap beside it does as well. Returns a function that ends all this.
 */
export const attachZoom = (room: HTMLElement, picture: HTMLElement, onClose: () => void): (() => void) => {
  let view = WHOLE;
  const fingers = new Map<number, Point>();
  /** What the finger does since it was put down. The foil of a whole picture shines under one that moves sideways. */
  let deed: 'tap' | 'move' | 'pull' | 'shine' = 'tap';
  let start = { x: 0, y: 0, at: 0 };
  let lastTap = { x: 0, y: 0, at: Number.NEGATIVE_INFINITY };

  const pointOf = ({ clientX, clientY }: MouseEvent): Point => ({
    x: clientX - room.clientWidth / 2,
    y: clientY - room.clientHeight / 2,
  });
  /** Held, the picture follows the finger at once. Otherwise it glides to its place. */
  const show = (next: View, isHeld: boolean) => {
    view = next;
    picture.toggleAttribute('data-held', isHeld);
    picture.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.scale})`;
  };
  const settled = (next: View) =>
    settle(
      next,
      { width: picture.offsetWidth, height: picture.offsetHeight },
      { width: room.clientWidth, height: room.clientHeight },
    );

  const down = (event: PointerEvent) => {
    if ((event.target as Element).closest('button')) return;
    const here = pointOf(event);
    fingers.set(event.pointerId, here);
    deed = fingers.size === 1 ? 'tap' : 'move';
    start = { ...here, at: event.timeStamp };
  };

  const move = (event: PointerEvent) => {
    const before = fingers.get(event.pointerId);
    if (!before) return;
    // The button of the mouse was let go outside the window.
    if (event.pointerType === 'mouse' && event.buttons === 0) return up(event);
    const here = pointOf(event);
    const [, other] = [...fingers].find(([id]) => id !== event.pointerId) ?? [];
    if (deed === 'tap') {
      if (distance(start, here) < SLIP) return;
      if (view.scale > 1) deed = 'move';
      else deed = here.y - start.y > Math.abs(here.x - start.x) ? 'pull' : 'shine';
    } else if (other) {
      const scale = (view.scale * distance(here, other)) / Math.max(1, distance(before, other));
      const possible = Math.min(MOST * 1.25, Math.max(0.6, scale));
      show(grab(view, middle(before, other), middle(here, other), possible), true);
    } else if (deed !== 'shine') show(grab(view, before, here), true);
    fingers.set(event.pointerId, here);
  };

  const tap = (event: PointerEvent) => {
    if (!picture.contains(event.target as Node)) return onClose();
    const here = pointOf(event);
    const isSecond = event.timeStamp - lastTap.at < 350 && distance(here, lastTap) < 40;
    if (event.pointerType !== 'mouse' && !isSecond) {
      lastTap = { ...here, at: event.timeStamp };
      return;
    }
    lastTap.at = Number.NEGATIVE_INFINITY;
    show(view.scale > 1 ? WHOLE : settled(grab(view, here, here, CLOSER)), false);
  };

  const up = (event: PointerEvent) => {
    if (!fingers.delete(event.pointerId) || fingers.size > 0) return;
    if (deed === 'tap') {
      if (event.type === 'pointerup') tap(event);
      return;
    }
    const way = pointOf(event).y - start.y;
    const isFast = way > 30 && way / (event.timeStamp - start.at) > 0.5;
    if (deed === 'pull' && (way > 100 || isFast)) onClose();
    else show(settled(view), false);
  };

  const turn = (event: WheelEvent) => {
    event.preventDefault();
    const here = pointOf(event);
    // Two fingers on a trackpad arrive as small steps with the control key.
    const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002));
    show(settled(grab(view, here, here, Math.min(MOST, Math.max(1, view.scale * factor)))), true);
  };

  const listening = new AbortController();
  const options = { signal: listening.signal };
  room.addEventListener('pointerdown', down, options);
  room.addEventListener('pointermove', move, options);
  room.addEventListener('pointerup', up, options);
  room.addEventListener('pointercancel', up, options);
  room.addEventListener('wheel', turn, { ...options, passive: false });
  return () => listening.abort();
};
