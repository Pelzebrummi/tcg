import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

/**
 * Navigation in the way iOS apps do it, on top of the browser history.
 *
 * Every screen and every sheet is a history entry, so the swipe from the left edge and the browser's back button
 * always do what one expects. Tabs replace each other: going back never walks through the tabs one has visited.
 */

export interface SheetState {
  name: string;
  /** Small and serialisable, because it lives in the browser history. */
  data?: unknown;
}

/** What is on screen. */
export interface Place {
  path: string;
  /** Number of entries of this app below the current one. */
  index: number;
  /** Identifies a screen for its scroll position. Sheets share the key of the screen below them. */
  key: string;
  /** Path of the tab this screen was opened from. Null when the app was started with its address. */
  tab: string | null;
  sheets: readonly SheetState[];
}

type Motion = 'forward' | 'back' | 'none';
type Stored = Omit<Place, 'path'>;

/** The parts of `window` the router needs. */
export interface RouterWindow {
  history: Pick<History, 'state' | 'pushState' | 'replaceState' | 'back' | 'go'> & {
    scrollRestoration?: ScrollRestoration;
  };
  location: Pick<Location, 'pathname'>;
  scrollY: number;
  scrollTo(x: number, y: number): void;
  addEventListener(type: 'popstate', listener: (event: PopStateEvent) => void): void;
}

export interface Router {
  place(): Place;
  subscribe(listener: () => void): () => void;
  /** Opens a screen above the current one. From a sheet, the screen takes the place of the sheet. */
  push(path: string): void;
  /** Exchanges the current screen without a new history entry. */
  replace(path: string): void;
  /**
   * The current screen describes itself with another address, for example after a filter was set. It stays as it is,
   * with its sheets, its state and its scroll position.
   */
  rename(path: string): void;
  /**
   * Leaves a screen that has done its job for good, for example the search for another card, and shows `path`. The
   * screen `from` below it gives way too, because what it showed may no longer exist.
   */
  finish(path: string, from: string): void;
  /** One step back; `parent` is where to go when the app was started on this screen. */
  back(parent: string): void;
  /**
   * Goes back to the nearest screen below that fits, over several steps if need be. When there is none, because the app
   * was started above it, the lowest screen gives way to `path`.
   */
  backTo(fits: (path: string) => boolean, path: string): void;
  /** Shows a root screen. A second tap on the active tab scrolls to the top. */
  tab(path: string): void;
  openSheet(name: string, data?: unknown): void;
  /** Shows something else on the topmost sheet, or on the one `count` steps back, without a new step. */
  exchangeSheet(data: unknown, count?: number): void;
  /** Closes the topmost sheet, or as many as given in one step. */
  closeSheet(count?: number): void;
  /** Scroll position a screen had when it was left. Lists start with it so they render the right rows at once. */
  scrollOf(place: Place): number;
}

export const createRouter = (
  win: RouterWindow,
  /** Renders the new place, then lets the router scroll. Without an animation both must happen immediately. */
  transition: (motion: Motion, render: () => void, scroll: () => void) => void,
): Router => {
  const listeners = new Set<() => void>();
  const scrollByKey = new Map<string, number>();
  const tabs = new Map<string, string>();
  /** Current addresses by key, where the history may still hold an older one, see rename(). */
  const renamed = new Map<string, string>();
  let count = 0;
  /** What to do once the router has gone back, instead of showing the screen that is there. */
  let arrive: (() => void) | null = null;
  const newKey = () => `${Date.now().toString(36)}.${count++}`;

  const read = (): Place => {
    const stored = win.history.state as Partial<Stored> | null;
    const key = stored?.key ?? newKey();
    return {
      path: renamed.get(key) ?? win.location.pathname,
      index: stored?.index ?? 0,
      key,
      tab: stored?.tab ?? null,
      sheets: stored?.sheets ?? [],
    };
  };
  const store = ({ path: _path, ...rest }: Place): Stored => rest;

  // A sheet belongs to what happened before a reload, so the app starts with the screen below it.
  const start = read();
  const leftOpen = start.sheets.length;
  let place: Place = { ...start, index: start.index - leftOpen, sheets: [] };
  win.history.replaceState(store(place), '');
  if (place.index === 0) tabs.set(place.path, place.key);
  if (win.history.scrollRestoration) win.history.scrollRestoration = 'manual';

  /** Where the history is. The screen follows a moment later, when the browser has a picture of the old one. */
  let goal = place;

  const show = (next: Place, motion: Motion, scrollTo: number | null) => {
    goal = next;
    // An open sheet keeps the page from scrolling. WebKit crashes when that ends in the middle of a transition.
    const isHeld = place.sheets.length > 0;
    transition(
      isHeld ? 'none' : motion,
      () => {
        // In that moment one may have gone on or back again.
        if (goal !== next) return;
        place = next;
        for (const listener of listeners) listener();
      },
      () => {
        if (goal === next && scrollTo !== null) win.scrollTo(0, scrollTo);
      },
    );
  };
  const remember = () => scrollByKey.set(place.key, win.scrollY);
  const correctAddress = (here: Place) => {
    if (here.path !== win.location.pathname) win.history.replaceState(store(here), '', here.path);
  };

  const setTab = (path: string) => {
    const key = tabs.get(path) ?? newKey();
    tabs.set(path, key);
    const next: Place = { path, index: 0, key, tab: path, sheets: [] };
    win.history.replaceState(store(next), '', path);
    show(next, 'none', scrollByKey.get(key) ?? 0);
  };

  win.addEventListener('popstate', (event) => {
    if (arrive) {
      const run = arrive;
      arrive = null;
      run();
      return;
    }
    const next = read();
    correctAddress(next);
    if (next.key === place.key) {
      show(next, 'none', null);
      return;
    }
    // While a finger drags the page back, iOS animates by itself.
    const animated = event.hasUAVisualTransition === true;
    const motion = animated ? 'none' : next.index < place.index ? 'back' : 'forward';
    if (place.sheets.length === 0) remember();
    show(next, motion, scrollByKey.get(next.key) ?? 0);
  });

  // Their steps would otherwise lead back to nothing.
  if (leftOpen > 0) win.history.go(-leftOpen);

  return {
    place: () => place,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    push: (path) => {
      // The second tap of two quick ones, before the first one shows.
      if (goal !== place && goal.path === path) return;
      remember();
      const fromSheet = place.sheets.length > 0;
      const index = fromSheet ? place.index : place.index + 1;
      const next: Place = { path, index, key: newKey(), tab: place.tab, sheets: [] };
      if (fromSheet) win.history.replaceState(store(next), '', path);
      else win.history.pushState(store(next), '', path);
      show(next, 'forward', 0);
    },
    replace: (path) => {
      const next: Place = { ...place, path, key: newKey(), sheets: [] };
      win.history.replaceState(store(next), '', path);
      show(next, 'none', 0);
    },
    rename: (path) => {
      // The next screen may already have its entry while this one is still visible.
      if ((win.history.state as Partial<Stored> | null)?.key !== place.key) return;
      renamed.set(place.key, path);
      const next: Place = { ...place, path };
      try {
        win.history.replaceState(store(next), '', path);
      } catch {
        // Safari refuses more than a hundred changes in a short time. Coming back to the entry corrects its address.
      }
      show(next, 'none', null);
    },
    finish: (path, from) => {
      const own = place.path;
      const open = () => {
        const below = read();
        const isOver = below.path === from || below.path === own;
        const index = isOver ? below.index : below.index + 1;
        const next: Place = below.path === path ? below : { ...below, path, index, key: newKey() };
        if (isOver) win.history.replaceState(store(next), '', path);
        else win.history.pushState(store(next), '', path);
        show(next, isOver ? 'back' : 'forward', scrollByKey.get(next.key) ?? 0);
      };
      const steps = Math.min(place.index, place.sheets.length + 1);
      if (steps > 0) {
        arrive = open;
        win.history.go(-steps);
      } else open();
    },
    back: (parent) => {
      if (place.index > 0) {
        win.history.back();
        return;
      }
      const next: Place = { path: parent, index: 0, key: newKey(), tab: null, sheets: [] };
      win.history.replaceState(store(next), '', parent);
      show(next, 'back', 0);
    },
    backTo: (fits, path) => {
      const look = () => {
        const here = read();
        if (here.sheets.length === 0 && fits(here.path)) {
          correctAddress(here);
          show(here, 'back', scrollByKey.get(here.key) ?? 0);
        } else if (here.index > 0) {
          arrive = look;
          win.history.back();
        } else {
          const next: Place = { ...here, path, key: newKey(), sheets: [] };
          win.history.replaceState(store(next), '', path);
          show(next, 'back', 0);
        }
      };
      if (place.sheets.length === 0) remember();
      look();
    },
    tab: (path) => {
      if (place.path === path && place.sheets.length === 0) {
        win.scrollTo(0, 0);
        return;
      }
      // The key of a tab's root screen keeps its scroll position while other tabs are visible.
      if (place.index === 0) tabs.set(place.path, place.key);
      if (place.sheets.length === 0) remember();
      const descend = () => {
        const { index } = read();
        if (index === 0) setTab(path);
        else {
          arrive = descend;
          win.history.go(-index);
        }
      };
      // A second tap may come before the browser has gone back. Going twice would lead out of the app.
      if (arrive) arrive = descend;
      else descend();
    },
    openSheet: (name, data) => {
      const next: Place = { ...place, index: place.index + 1, sheets: [...place.sheets, { name, data }] };
      win.history.pushState(store(next), '');
      show(next, 'none', null);
    },
    exchangeSheet: (data, count = 0) => {
      const exchange = () => {
        const here = read();
        const next: Place = { ...here, sheets: here.sheets.with(-1, { ...here.sheets.at(-1)!, data }) };
        win.history.replaceState(store(next), '');
        show(next, 'none', null);
      };
      if (count > 0) {
        arrive = exchange;
        win.history.go(-count);
      } else exchange();
    },
    closeSheet: (count = 1) => {
      const open = Math.min(count, place.sheets.length);
      if (open > 0) win.history.go(-open);
    },
    scrollOf: (p) => scrollByKey.get(p.key) ?? 0,
  };
};

/** On the desktop screens change without travelling across the window. */
const still = () => matchMedia('(min-width: 1024px), (prefers-reduced-motion: reduce)').matches;

const animate = (motion: Motion, render: () => void, scroll: () => void): void => {
  const apply = () => {
    flushSync(render);
    scroll();
  };
  if (motion === 'none' || !document.startViewTransition || still()) {
    apply();
    return;
  }
  document.documentElement.dataset.motion = motion;
  const transition = document.startViewTransition(apply);
  transition.finished.finally(() => delete document.documentElement.dataset.motion);
};

export const router: Router = createRouter(window, animate);

export const usePlace = (): Place => useSyncExternalStore(router.subscribe, router.place);

/**
 * A sheet that belongs to the current screen, for example `const edit = useSheet<{ id: number }>('edit')`.
 * Opening it again while it is open leads one page deeper inside the same sheet, and the back gesture leads back.
 */
export const useSheet = <T = undefined>(name: string) => {
  const { sheets } = usePlace();
  const pages = sheets.filter((sheet) => sheet.name === name);
  return {
    isOpen: pages.length > 0,
    data: pages.at(-1)?.data as T | undefined,
    /** Number of open pages: 1 for the first. */
    level: pages.length,
    open: (data: T) => router.openSheet(name, data),
    /** Shows something else on this page, or on the one `count` steps back, for example the next of several photos. */
    exchange: (data: T, count?: number) => router.exchangeSheet(data, count),
    /** One page back, from the first page out of the sheet. */
    back: () => router.closeSheet(),
    /** Closes the sheet with all its pages. */
    close: () => router.closeSheet(pages.length),
  };
};

// ---- Route table ---------------------------------------------------------------------------------------------------

export type Params = Record<string, string>;

/** Matches '/sammlung/:id' and '/karte/*key'. The part after * may contain slashes. */
export const matchPath = (pattern: string, path: string): Params | null => {
  const wanted = pattern.split('/').filter(Boolean);
  const given = path.split('/').filter(Boolean);
  const params: Params = {};
  for (const [i, part] of wanted.entries()) {
    if (part.startsWith('*')) {
      if (given.length <= i) return null;
      params[part.slice(1)] = given.slice(i).map(decodeURIComponent).join('/');
      return params;
    }
    const value = given[i];
    if (value === undefined) return null;
    if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(value);
    else if (part !== value) return null;
  }
  return given.length === wanted.length ? params : null;
};

/** Address of a card in the catalogue. Print keys contain slashes, which stay readable. */
export const cardPath = (printKey: string): string => `/karte/${printKey.split('/').map(encodeURIComponent).join('/')}`;

/** Address of a set. Its key looks like that of a card. */
export const setPath = (setKey: string): string => `/sets/${setKey.split('/').map(encodeURIComponent).join('/')}`;
