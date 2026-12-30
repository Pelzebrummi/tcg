import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { remembered } from './memory.ts';
import { router } from './router.ts';
import { createStore, type Store, useStore } from './store.ts';

const wide = matchMedia('(min-width: 1024px)');
const followWide = (listener: () => void) => {
  wide.addEventListener('change', listener);
  return () => wide.removeEventListener('change', listener);
};

export const isWide = (): boolean => wide.matches;

/** True for the desktop layout with sidebar and tables. */
export const useWide = (): boolean => useSyncExternalStore(followWide, isWide);

/** Opened from the home screen, without the bars of the browser. */
export const isInstalled = (): boolean =>
  (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;

/** A device with the keyboard on its screen, where it covers half of everything. */
export const isTouch = (): boolean => matchMedia('(hover: none) and (pointer: coarse)').matches;

/** Runs when a part of the screen is left, in whatever way: by a tap, with the history or for another app. */
export const useOnLeave = (leave: () => void): void => {
  const run = useEffectEvent(leave);
  useEffect(() => {
    // At once, not when React gets round to it: iOS may throw the page away in a moment, and memory.ts writes it down.
    const onHide = () => document.visibilityState === 'hidden' && flushSync(run);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      run();
    };
  }, []);
};

const kept = remembered<unknown>('kept');

/**
 * useState that survives leaving the screen, for example filters or open groups. The value belongs to the history
 * entry: it is there again after going back, switching tabs or loading the page anew, and a newly opened screen starts
 * fresh. With an owner it belongs to that instead, wherever it is shown. Only what JSON can hold, and sets.
 */
export const useKept = <T>(
  name: string,
  initial: T | (() => T),
  owner?: string,
): [T, (next: T | ((current: T) => T)) => void] => {
  const [id] = useState(() => `${owner ?? router.place().key}/${name}`);
  const [value, setValue] = useState<T>(() =>
    kept.has(id) ? (kept.get(id) as T) : initial instanceof Function ? initial() : initial,
  );
  const latest = useRef(value);
  const update = useCallback(
    (next: T | ((current: T) => T)) => {
      latest.current = next instanceof Function ? next(latest.current) : next;
      // Not left to React, which does nothing any more once the screen is gone.
      kept.set(id, latest.current);
      setValue(latest.current);
    },
    [id],
  );
  return [value, update];
};

const preferences = new Map<string, Store<unknown>>();
const storageKey = (name: string) => `kartei-${name}`;

const stored = (name: string, initial: unknown): unknown => {
  try {
    const text = localStorage.getItem(storageKey(name));
    return text === null ? initial : JSON.parse(text);
  } catch {
    // Unreadable or forbidden storage: start with the default.
    return initial;
  }
};

const preference = <T>(name: string, initial: T): Store<T> => {
  const known = preferences.get(name);
  if (known) return known as Store<T>;
  const store = createStore(stored(name, initial));
  preferences.set(name, store);
  // Another window has stored something. Without it, the next choice here would undo that one.
  window.addEventListener('storage', ({ key }) => key === storageKey(name) && store.set(stored(name, initial)));
  return store as Store<T>;
};

/** A choice that belongs to this device and stays after closing the app, for example list or grid. */
export const usePreference = <T>(name: string, initial: T): [T, (next: T) => void] => {
  const store = preference(name, initial);
  const value = useStore(store);
  const update = useCallback(
    (next: T) => {
      store.set(next);
      try {
        localStorage.setItem(storageKey(name), JSON.stringify(next));
      } catch {
        // Without storage the choice lasts until the app is closed.
      }
    },
    [store, name],
  );
  return [value, update];
};
