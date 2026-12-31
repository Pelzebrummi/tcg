import { CaretLeftIcon } from '@phosphor-icons/react/CaretLeft';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { router } from '../app/router.ts';
import { isTouch, useWide } from '../app/screen.ts';
import { cx } from './cx.ts';
import { movePage, movesOfPage } from './longList.ts';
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
  const measure = () => {
    screen.style.setProperty('--pinned', `${Math.floor(part.getBoundingClientRect().height)}px`);
  };
  // Not only with the next picture. A list may be about to lead back to its cards.
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(part);
  return () => {
    observer.disconnect();
    screen.style.removeProperty('--pinned');
  };
};

/**
 * When an app on the home screen is turned upright the status bar comes back, and iOS moves the page by its height.
 * That would scroll the large title away.
 */
const keepPlace = () => {
  let height = innerHeight;
  let place = scrollY;
  const look = () => {
    const bar = window.screen.height - innerHeight;
    if (innerHeight !== height && bar > 0 && Math.abs(scrollY - place - bar) <= 1) movePage(place);
    height = innerHeight;
    place = scrollY;
  };
  const over = new AbortController();
  for (const type of ['scroll', 'resize']) addEventListener(type, look, { signal: over.signal, passive: true });
  return () => over.abort();
};

/** For so long, content that arrives late may still lead back to where one was. */
const PATIENCE_MS = 8000;
const TOUCHES = ['pointerdown', 'wheel', 'keydown'] as const;

/** Calls `end` when that time is over, at the first touch or when the function it returns is called. */
const patiently = (end: () => void): (() => void) => {
  const stop = () => {
    clearTimeout(limit);
    for (const type of TOUCHES) removeEventListener(type, stop);
    end();
  };
  const limit = setTimeout(stop, PATIENCE_MS);
  for (const type of TOUCHES) addEventListener(type, stop, { passive: true });
  return stop;
};

/**
 * Goes on scrolling to where one was while the page is still too short for that. What comes from the server is only
 * there a moment later, for example after iOS has thrown the page out of memory.
 */
const reachPlace = (screen: HTMLElement) => {
  const top = router.scrollOf(router.place());
  if (top === 0) return;
  const root = document.documentElement;
  const moves = movesOfPage();
  let wasShort = false;
  const observer = new ResizeObserver(() => {
    // In a window of another size the list has led to its cards by itself.
    if (movesOfPage() !== moves) return stop();
    if (wasShort) window.scrollTo(0, top);
    wasShort = root.scrollHeight - root.clientHeight < top;
    if (!wasShort) stop();
  });
  const stop = patiently(() => observer.disconnect());
  observer.observe(screen);
  return stop;
};

/**
 * Puts the focus on the title of a new screen, which screen readers then announce. Back on a screen one goes on at the
 * link one has followed. In a long list that is only there once its lines are drawn.
 */
const focusStart = (screen: HTMLElement, title: HTMLElement) => {
  const last = router.openedFrom(router.place());
  const find = () => last !== undefined && screen.querySelector<HTMLElement>(`a[href="${CSS.escape(last)}"]`);
  const link = find();
  // WebKit would draw the frame for keys, because a tap on a link gives it no focus.
  const quietly: FocusOptions = isTouch() ? { preventScroll: true, focusVisible: false } : { preventScroll: true };
  (link || title).focus(quietly);
  if (link || last === undefined) return;
  const observer = new MutationObserver(() => {
    const late = document.activeElement === title && find();
    if (late) late.focus(quietly);
    if (document.activeElement !== title) stop();
  });
  const stop = patiently(() => observer.disconnect());
  observer.observe(screen, { childList: true, subtree: true });
  return stop;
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

  useLayoutEffect(() => {
    // Loading the page anew has scrolled it to the top.
    if (screensShown === 0) window.scrollTo(0, router.scrollOf(router.place()));
    return reachPlace(screen.current!);
  }, []);

  useEffect(keepPlace, []);

  useEffect(() => {
    // At the start of the app the focus stays where the browser puts it, and a field with autoFocus keeps it.
    const isNew = screensShown++ > 0 && !screen.current!.contains(document.activeElement);
    if (isNew) return focusStart(screen.current!, heading.current!);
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
        {inline && <div className={css.colour} aria-hidden />}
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
