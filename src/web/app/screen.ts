import { useCallback, useState, useSyncExternalStore } from 'react';
import { router } from './router.ts';
import { createStore, type Store, useStore } from './store.ts';

const wide = matchMedia('(min-width: 1024px)');
const followWide = (listener: () => void) => {
  wide.addEventListener('change', listener);
  return () => wide.removeEventListener('change', listener);
};

/** True for the desktop layout with sidebar and tables. */
export const useWide = (): boolean => useSyncExternalStore(followWide, () => wide.matches);

/** Opened from the home screen, without the bars of the browser. */
export const isInstalled = (): boolean =>
  (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;

const kept = new Map<string, unknown>();

/**
 * useState that survives leaving the screen, for example filters or open groups. The value belongs to the history
 * entry: it is there again after going back or switching tabs, and a newly opened screen starts fresh.
 */
export const useKept = <T>(name: string, initial: T | (() => T)): [T, (next: T | ((current: T) => T)) => void] => {
  const [id] = useState(() => `${router.place().key}/${name}`);
  const [value, setValue] = useState<T>(() =>
    kept.has(id) ? (kept.get(id) as T) : initial instanceof Function ? initial() : initial,
  );
  const update = useCallback(
    (next: T | ((current: T) => T)) =>
      setValue((current) => {
        const result = next instanceof Function ? next(current) : next;
        kept.set(id, result);
        return result;
      }),
    [id],
  );
  return [value, update];
};

const preferences = new Map<string, Store<unknown>>();
const storageKey = (name: string) => `kartei-${name}`;

const preference = <T>(name: string, initial: T): Store<T> => {
  let store = preferences.get(name);
  if (!store) {
    let saved: unknown = initial;
    try {
      const text = localStorage.getItem(storageKey(name));
      if (text !== null) saved = JSON.parse(text);
    } catch {
      // Unreadable or forbidden storage: start with the default.
    }
    store = createStore<unknown>(saved);
    preferences.set(name, store);
  }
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
