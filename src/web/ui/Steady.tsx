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
    const shift = part.current!.getBoundingClientRect().top - before.current;
    before.current = null;
    if (shift !== 0) scrollerOf(part.current!).scrollBy(0, shift);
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
