import { CaretLeftIcon } from '@phosphor-icons/react/CaretLeft';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { router } from '../app/router.ts';
import { useWide } from '../app/screen.ts';
import { cx } from './cx.ts';
import css from './Screen.module.css';

export interface ScreenProps {
  title: string;
  /** Where "back" leads when the app was started on this screen, with the name of that screen. */
  back?: { to: string; label: string };
  /** Buttons at the right end of the title bar. */
  actions?: ReactNode;
  /** Stays below the title bar while scrolling, for example search and filters. */
  pinned?: ReactNode;
  /** reading: a narrow column for text and forms. full: all the room there is. */
  width?: 'reading' | 'full';
  children: ReactNode;
}

let screensShown = 0;

/** Sets --covered for sticky parts of the content, which have their place below the title bar and the pinned part. */
const measurePinned = (part: HTMLDivElement) => {
  const screen = part.parentElement!;
  const observer = new ResizeObserver(() => {
    screen.style.setProperty('--pinned', `${Math.floor(part.getBoundingClientRect().height)}px`);
  });
  observer.observe(part);
  return () => {
    observer.disconnect();
    screen.style.removeProperty('--pinned');
  };
};

/**
 * Frame of every screen: title bar, large title and content. On the phone the large title moves into the bar while
 * scrolling, as in the apps of iOS. The page itself scrolls, so a tap on the status bar leads back to the top.
 */
export const Screen = ({ title, back, actions, pinned, width = 'full', children }: ScreenProps) => {
  const wide = useWide();
  // Without a back button the large title shares the line with the actions.
  const inline = !wide && !back;
  const screen = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [isScrolled, setScrolled] = useState(false);

  useEffect(() => {
    document.title = title === 'Kartei' ? title : `${title} – Kartei`;
  }, [title]);

  useEffect(() => {
    // Screen readers announce the new screen. At the start of the app the focus stays where the browser puts it, and a
    // field with autoFocus keeps it.
    const isNew = screensShown++ > 0 && !screen.current?.contains(document.activeElement);
    if (isNew) heading.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const target = heading.current;
    if (wide || !target) return;
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry!.isIntersecting), {
      rootMargin: inline ? '0px' : '-46px 0px 0px',
      threshold: 0.35,
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [wide, inline]);

  const h1 = (
    <h1 ref={heading} tabIndex={-1} data-screen-title className={wide ? css.wideTitle : css.largeTitle}>
      {title}
    </h1>
  );
  return (
    <div ref={screen} className={cx(css.screen, css[width], inline && css.inline)}>
      <header className={cx(css.top, isScrolled && css.scrolled)}>
        <div className={css.bar}>
          <div className={css.start}>
            {back && (
              <button type="button" className={css.back} onClick={() => router.back(back.to)}>
                <CaretLeftIcon size={22} weight="bold" aria-hidden />
                <span>{back.label}</span>
              </button>
            )}
            {wide && h1}
          </div>
          {!wide && (
            <div className={css.compactTitle} aria-hidden>
              {title}
            </div>
          )}
          <div className={css.actions}>{actions}</div>
        </div>
      </header>
      {!wide && h1}
      {pinned && (
        <div ref={measurePinned} className={css.pinned}>
          {pinned}
        </div>
      )}
      <div className={css.body}>{children}</div>
    </div>
  );
};
