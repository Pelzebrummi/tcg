import { createSignal } from './store.ts';

/*
 * What this window knows about its screens, for example filters and how far one has scrolled. It outlasts a reload: a new
 * version causes one, and so does iOS when it has thrown the page out of memory.
 */

const STORED_AS = 'kartei-window';

/** JSON knows no sets. */
const pack = (_key: string, value: unknown) => (value instanceof Set ? { set: [...value], isSet: true } : value);
const unpack = (_key: string, value: { set?: unknown[]; isSet?: true } | null) =>
  value?.isSet ? new Set(value.set) : value;

const load = (): Record<string, [string, unknown][]> => {
  try {
    return JSON.parse(sessionStorage.getItem(STORED_AS) ?? '{}', unpack);
  } catch {
    // Unreadable or forbidden storage: start with nothing.
    return {};
  }
};

const before = load();
const maps = new Map<string, Map<string, unknown>>();

/** A map that is filled as before when the page was loaded anew. */
export const remembered = <T>(name: string): Map<string, T> => {
  const map = new Map(before[name]) as Map<string, T>;
  maps.set(name, map);
  return map;
};

/** The page may be gone in a moment. Last chance to put something into a map. */
export const beforeSaving = createSignal();

/** Writes the maps down as they are now. */
export const writeDown = (): void => {
  try {
    const all = Object.fromEntries(Array.from(maps, ([name, map]) => [name, [...map]]));
    sessionStorage.setItem(STORED_AS, JSON.stringify(all, pack));
  } catch {
    // Without storage a reload starts with nothing.
  }
};
const save = () => {
  beforeSaving.emit();
  writeDown();
};
addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  save();
  // A number that is still being typed is only taken over in this moment.
  setTimeout(save);
});

/** For a new person at the device, and when what is remembered may be the reason for a failure. */
export const forgetScreens = (): void => {
  for (const map of maps.values()) map.clear();
};
