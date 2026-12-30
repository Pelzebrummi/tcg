import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { beforeSaving, remembered } from './memory.ts';

/**
 * Navigation in the way iOS apps do it, on top of the browser history.
 *
 * Every screen and every sheet is a history entry, so the swipe from the left edge and the browser's back button
 * always do what one expects. Tabs replace each other: going back never walks through the tabs one has visited.
 */

/** A screen in the history, without what is open above it. */
export interface Step {
  path: string;
  /** Identifies a screen for its scroll position and everything else it remembers. */
  key: string;
}

export interface SheetState {
  name: string;
  /** Small and serialisable, because it lives in the browser history. */
  data?: unknown;
  /** Not a sheet but a mode of the screen, which stays in use and scrolls on. */
  isMode?: true;
}

/** What is on screen. Sheets share the key of the screen below them. */
export interface Place extends Step {
  /** Number of entries of this app below the current one. */
  index: number;
  /** The screens this one was opened from, beginning with the root of its tab. */
  below: readonly Step[];
  sheets: readonly SheetState[];
}

/** What the router has to know again after the page was loaded anew. */
export interface RouterMemory {
  /** Scroll positions by key. */
  scrolls: Map<string, number>;
  /** What is open in the tabs that are not on screen, by the path of the tab. */
  tabs: Map<string, readonly Step[]>;
}

export const createMemory = (): RouterMemory => ({ scrolls: new Map(), tabs: new Map() });

/** swiped: iOS has already moved the sheet away under the finger. */
type Motion = 'forward' | 'back' | 'swiped' | 'none';
type Stored = Omit<Place, 'path'>;

/** The parts of `window` the router needs. */
export interface RouterWindow {
  history: Pick<History, 'state' | 'pushState' | 'replaceState' | 'back' | 'go' | 'scrollRestoration'>;
  location: Pick<Location, 'pathname'>;
  document: { documentElement: Pick<HTMLElement, 'toggleAttribute'> };
  CSS: { supports(property: string, value: string): boolean };
  scrollY: number;
  scrollTo(x: number, y: number): void;
  addEventListener(type: 'popstate', listener: (event: PopStateEvent) => void): void;
  addEventListener(type: 'scrollend', listener: () => void): void;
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
  /** Shows the root of a tab, and scrolls to its top when it is there already. What was open before is left for good. */
  tab(path: string): void;
  /**
   * For the tab bar of the phone: shows a tab as it was left. The one that is on screen goes back to its root, and so
   * does another one that is to start `anew`.
   */
  switchTab(path: string, anew?: boolean): void;
  /** Whether a screen can be returned to: it is on screen, below it or open in another tab. */
  holds(key: string): boolean;
  /** Path of the screen that was opened last from this one. */
  openedFrom(place: Place): string | undefined;
  /**
   * Opens a place again that one has left. Its topmost sheet starts anew; sheets that are open instead close for it.
   * When its screen is gone, too, it comes back above the current one. A screen that is still open in another tab is
   * shown there.
   */
  reopen(was: Place): void;
  openSheet(name: string, data?: unknown): void;
  /** The screen serves another purpose until one goes back, for example choosing several cards. */
  openMode(name: string): void;
  /** Shows something else on the topmost sheet, or on the one `count` steps back, without a new step. */
  exchangeSheet(data: unknown, count?: number): void;
  /** Closes the topmost sheet, or as many as given in one step. */
  closeSheet(count?: number): void;
  /** Scroll position a screen had when it was left. Lists start with it so they render the right rows at once. */
  scrollOf(place: Place): number;
  /** Writes down where the current screen is scrolled to. */
  noteScroll(): void;
}

export const createRouter = (
  win: RouterWindow,
  /** Renders the new place, then lets the router scroll. Without an animation both must happen immediately. */
  transition: (motion: Motion, render: () => void, scroll: () => void) => void,
  { scrolls, tabs }: RouterMemory = createMemory(),
): Router => {
  const listeners = new Set<() => void>();
  const opened = new Map<string, string>();
  /** Current addresses by key, where the history may still hold an older one, see rename(). */
  const renamed = new Map<string, string>();
  /** What to do once the router has gone back, instead of showing the screen that is there. */
  let arrive: (() => void) | null = null;
  /** How many sheets are about to close, until the browser has gone back. */
  let closing = 0;
  const newKey = () => Math.random().toString(36).slice(2);

  const read = (): Place => {
    const stored = win.history.state as Partial<Stored> | null;
    const key = stored?.key ?? newKey();
    return {
      path: renamed.get(key) ?? win.location.pathname,
      index: stored?.index ?? 0,
      key,
      below: stored?.below ?? [],
      sheets: stored?.sheets ?? [],
    };
  };
  const store = ({ path: _path, ...rest }: Place): Stored => rest;
  /** The way to a screen: the ones below it and itself. */
  const wayTo = ({ below, path, key }: Place): readonly Step[] => [...below, { path, key }];

  // A sheet belongs to what happened before a reload, so the app starts with the screen below it.
  const start = read();
  const leftOpen = start.sheets.length;
  let place: Place = { ...start, index: start.index - leftOpen, sheets: [] };
  win.history.replaceState(store(place), '');
  // The browser would scroll before the screen is there that belongs to the position.
  win.history.scrollRestoration = 'manual';

  /** Of all browsers only the one of the iPhone knows this property. */
  const isIphone = win.CSS.supports('-webkit-touch-callout', 'none');
  /** An open sheet keeps the screen below it from scrolling. */
  const isCovered = () => place.sheets.some(({ isMode }) => !isMode);

  /** Where the history is. The screen follows a moment later, when the browser has a picture of the old one. */
  let goal = place;

  /**
   * Entries of which the browser has a picture of something else, because that was still visible when the next one came
   * above them, and where it was scrolled to. While a finger drags the next one away, iOS shows such a picture only if
   * the page is scrolled to the very same place, so it always stays a point away from there.
   */
  const strange = new Map<number, number>();
  const stayAway = () => {
    const taken = strange.get(place.index - 1);
    // Room for that on a short page, see Shell.module.css.
    win.document.documentElement.toggleAttribute('data-spare', taken !== undefined);
    if (taken === Math.round(win.scrollY)) win.scrollTo(0, taken + 1);
  };
  win.addEventListener('scrollend', stayAway);

  const show = (next: Place, motion: Motion, scrollTo: number | null) => {
    goal = next;
    transition(
      // WebKit crashes when the page may scroll again in the middle of a transition.
      isCovered() && motion !== 'swiped' ? 'none' : motion,
      () => {
        // In that moment one may have gone on or back again.
        if (goal !== next) return;
        place = next;
        for (const listener of listeners) listener();
      },
      () => {
        if (goal !== next) return;
        if (scrollTo !== null) win.scrollTo(0, scrollTo);
        stayAway();
      },
    );
  };
  const remember = () => {
    if (!isCovered()) scrolls.set(place.key, win.scrollY);
  };
  const holds = (key: string) => [wayTo(place), ...tabs.values()].some((way) => way.some((step) => step.key === key));
  const correctAddress = (here: Place) => {
    if (here.path !== win.location.pathname) win.history.replaceState(store(here), '', here.path);
  };

  /**
   * Leaves what is on screen for something above it. While a finger drags that away again, iOS shows its picture of
   * what lies below, but not if it is somewhere else on its page and iOS is not to scroll there. So this stands in
   * every entry one leaves, and is taken back on the return, before the browser gets to it. Other browsers have looked
   * by then, and would scroll to where the screen was left, whatever has happened there since.
   */
  const addEntry = (next: Place, path?: string) => {
    strange.delete(next.index - 1);
    if (isIphone) win.history.scrollRestoration = 'auto';
    win.history.pushState(store(next), '', path);
    win.history.scrollRestoration = 'manual';
  };
  /** Writes an entry while the screen that belongs below it is not visible. */
  const addUnseen = (next: Place, path: string) => {
    strange.set(next.index - 1, Math.round(win.scrollY));
    win.history.pushState(store(next), '', path);
  };
  /** Writes the entry of a new screen above the current one. From a sheet it takes the place of the sheet. */
  const putAbove = (path: string, key = newKey()): Place => {
    const isFromSheet = place.sheets.length > 0;
    const index = isFromSheet ? place.index : place.index + 1;
    const next: Place = { path, index, key, below: wayTo(place), sheets: [] };
    if (isFromSheet) win.history.replaceState(store(next), '', path);
    else addEntry(next, path);
    return next;
  };

  const openStep = (step: SheetState) => {
    remember();
    const next: Place = { ...place, index: place.index + 1, sheets: [...place.sheets, step] };
    addEntry(next);
    show(next, 'none', null);
  };

  const changeTab = (path: string, isKept: boolean, anew: boolean) => {
    const here = wayTo(place);
    const [root] = here;
    const isActive = root!.path === path;
    const known = isActive ? here : (tabs.get(path) ?? [{ path, key: newKey() }]);
    const way = isActive || anew ? known.slice(0, 1) : known;
    if (place.index === 0 && way[0]!.key === place.key) {
      win.scrollTo(0, 0);
      return;
    }
    remember();
    if (!isActive) tabs.set(root!.path, isKept ? here : [root!]);
    const build = () => {
      const { index } = read();
      if (index > 0) {
        arrive = build;
        win.history.go(-index);
        return;
      }
      tabs.delete(path);
      let next = place;
      for (const [at, step] of way.entries()) {
        const now = renamed.get(step.key) ?? step.path;
        next = { path: now, index: at, key: step.key, below: way.slice(0, at), sheets: [] };
        if (at === 0) win.history.replaceState(store(next), '', now);
        else addUnseen(next, now);
      }
      show(next, 'none', scrolls.get(next.key) ?? 0);
    };
    // A second tap may come before the browser has gone back. Going twice would lead out of the app.
    if (arrive) arrive = build;
    else build();
  };

  win.addEventListener('popstate', (event) => {
    win.history.scrollRestoration = 'manual';
    closing = 0;
    if (arrive) {
      const run = arrive;
      arrive = null;
      run();
      return;
    }
    const next = read();
    correctAddress(next);
    // While a finger drags the page back, iOS animates by itself.
    const isSwiped = event.hasUAVisualTransition === true;
    if (next.key === place.key) {
      show(next, isSwiped ? 'swiped' : 'none', null);
      return;
    }
    const motion = isSwiped ? 'none' : next.index < place.index ? 'back' : 'forward';
    remember();
    show(next, motion, scrolls.get(next.key) ?? 0);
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
      opened.set(place.key, path);
      show(putAbove(path), 'forward', 0);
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
        const under = read();
        const isOver = under.path === from || under.path === own;
        const index = isOver ? under.index : under.index + 1;
        const below = isOver ? under.below : wayTo(under);
        const next: Place = under.path === path ? under : { ...under, path, index, below, key: newKey() };
        if (isOver) win.history.replaceState(store(next), '', path);
        else addUnseen(next, path);
        show(next, isOver ? 'back' : 'forward', scrolls.get(next.key) ?? 0);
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
      const next: Place = { path: parent, index: 0, key: newKey(), below: [], sheets: [] };
      win.history.replaceState(store(next), '', parent);
      show(next, 'back', 0);
    },
    backTo: (fits, path) => {
      const look = () => {
        const here = read();
        if (here.sheets.length === 0 && fits(here.path)) {
          correctAddress(here);
          show(here, 'back', scrolls.get(here.key) ?? 0);
        } else if (here.index > 0) {
          arrive = look;
          win.history.back();
        } else {
          const next: Place = { ...here, path, key: newKey(), sheets: [] };
          win.history.replaceState(store(next), '', path);
          show(next, 'back', 0);
        }
      };
      remember();
      look();
    },
    tab: (path) => changeTab(path, false, true),
    switchTab: (path, anew = false) => changeTab(path, true, anew),
    holds,
    openedFrom: ({ key }) => opened.get(key),
    reopen: (was) => {
      const addSheets = (below: Place, sheets: readonly SheetState[]) => {
        let next = below;
        for (const sheet of sheets) {
          next = { ...next, index: next.index + 1, sheets: [...next.sheets, sheet] };
          win.history.pushState(store(next), '');
        }
        return next;
      };
      const tab = [...tabs].find(([, way]) => way.at(-1)!.key === was.key)?.[0];
      if (tab && was.sheets.length === 0) {
        changeTab(tab, true, false);
        return;
      }
      remember();
      if (place.key !== was.key) {
        // As it was left, with everything its screen remembers.
        const next = putAbove(was.path, holds(was.key) ? newKey() : was.key);
        show(addSheets(next, was.sheets), 'forward', scrolls.get(next.key) ?? 0);
        return;
      }
      const isOpen = (at: number) => JSON.stringify(was.sheets[at]) === JSON.stringify(place.sheets[at]);
      let kept = 0;
      while (kept < was.sheets.length - 1 && isOpen(kept)) kept++;
      const lowest = place.index - place.sheets.length + kept;
      const open = () => {
        const here = read();
        if (here.index > lowest) {
          arrive = open;
          win.history.go(lowest - here.index);
          return;
        }
        // For a moment without it. Otherwise the form that is open would go on in the sheet of the one that comes back.
        show(here, 'none', null);
        show(addSheets(here, was.sheets.slice(kept)), 'none', null);
      };
      if (arrive || closing > 0) arrive = open;
      else open();
    },
    openSheet: (name, data) => openStep({ name, data }),
    openMode: (name) => openStep({ name, isMode: true }),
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
      const more = Math.min(count, place.sheets.length) - closing;
      if (more <= 0) return;
      closing += more;
      win.history.go(-more);
    },
    scrollOf: ({ key }) => scrolls.get(key) ?? 0,
    noteScroll: remember,
  };
};

/** While something new is rendered: true when a finger has already moved it into its place. */
export const isSwiped = (): boolean => document.documentElement.dataset.motion === 'swiped';

/** On the desktop screens change without travelling across the window. */
const still = () => matchMedia('(min-width: 1024px), (prefers-reduced-motion: reduce)').matches;

let movements = 0;
/** Tells the styles how the page moves until the returned function is called, or until it moves in another way. */
const move = (motion: Motion): (() => void) => {
  const { dataset } = document.documentElement;
  const own = ++movements;
  dataset.motion = motion;
  return () => {
    if (own === movements) delete dataset.motion;
  };
};

const animate = (motion: Motion, render: () => void, scroll: () => void): void => {
  const apply = () => {
    flushSync(render);
    scroll();
  };
  if (motion === 'swiped') {
    const end = move(motion);
    apply();
    // Two pictures later the sheet has reached its end.
    requestAnimationFrame(() => requestAnimationFrame(end));
    return;
  }
  if (motion === 'none' || !document.startViewTransition || still()) {
    apply();
    return;
  }
  const end = move(motion);
  const transition = document.startViewTransition(apply);
  transition.finished.finally(end);
  // Whoever goes on before the movement is over cuts it short, and browsers report that as an error.
  transition.ready.catch(() => {});
};

export const router: Router = createRouter(window, animate, {
  scrolls: remembered('scrolls'),
  tabs: remembered('tabs'),
});
beforeSaving.on(router.noteScroll);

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

/**
 * Address of a card in the catalogue. Print keys contain slashes, which stay readable. `lang` is the language one has
 * looked for, for a card that exists in several.
 */
export const cardPath = (printKey: string, lang?: string): string =>
  `${lang ? `/suchen/karte/${lang}` : '/karte'}/${printKey.split('/').map(encodeURIComponent).join('/')}`;

/** Address of a set. Its key looks like that of a card. */
export const setPath = (setKey: string): string => `/sets/${setKey.split('/').map(encodeURIComponent).join('/')}`;
