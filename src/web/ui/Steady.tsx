import { type ReactNode, useLayoutEffect, useRef } from 'react';

const scrollerOf = (part: HTMLElement): HTMLElement => {
  let around = part.parentElement;
  while (around && getComputedStyle(around).overflowY !== 'auto') around = around.parentElement;
  return around ?? document.documentElement;
};

/**
 * What is ticked in here stays under the finger, although something above it grows or shrinks by that, for example the
 * list of what was chosen.
 */
export const Steady = ({ className, children }: { className?: string; children: ReactNode }) => {
  const part = useRef<HTMLDivElement>(null);
  /** Where it stood before the change that is just taking effect. */
  const before = useRef<number | null>(null);
  useLayoutEffect(() => {
    const { style } = scrollerOf(part.current!);
    // Browsers do something similar by themselves, except at the top of a page. Together it would be too much.
    style.overflowAnchor = 'none';
    return () => {
      style.overflowAnchor = '';
    };
  }, []);
  // After every rendering, because each of them may be the answer to the change.
  useLayoutEffect(() => {
    if (before.current === null) return;
    const { style } = part.current!;
    const scroller = scrollerOf(part.current!);
    const shift = part.current!.getBoundingClientRect().top - before.current;
    before.current = null;
    if (shift === 0) return;
    // At its beginning a page cannot be scrolled back. There room above stands in for what is gone, and that is used
    // up first when something is added again.
    const room = Number.parseFloat(style.marginTop) || 0;
    const used = Math.min(room, Math.max(0, shift));
    const missing = Math.max(0, -shift - scroller.scrollTop);
    style.marginTop = `${room - used + missing}px`;
    scroller.scrollBy(0, shift - used + missing);
  });
  const note = () => {
    before.current = part.current!.getBoundingClientRect().top;
    // Not every change is accepted, and then nothing is rendered.
    setTimeout(() => {
      before.current = null;
    });
  };
  return (
    <div ref={part} className={className} onChangeCapture={note}>
      {children}
    </div>
  );
};
