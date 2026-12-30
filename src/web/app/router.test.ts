import { beforeEach, describe, expect, test } from 'vitest';
import { cardPath, createMemory, createRouter, matchPath, type Router, type RouterWindow } from './router.ts';

/** A browser history that works immediately, with a scroll position. */
const fakeWindow = (path = '/', isIphone = true) => {
  const entries: { path: string; state: unknown; restoration: ScrollRestoration }[] = [
    { path, state: null, restoration: 'auto' },
  ];
  let at = 0;
  let pop: (event: PopStateEvent) => void = () => {};
  let rest = () => {};
  let hasSpareRoom = false;
  const go = (steps: number, hasUAVisualTransition = false) => {
    at = Math.max(0, Math.min(entries.length - 1, at + steps));
    pop({ state: entries[at]!.state, hasUAVisualTransition } as PopStateEvent);
  };
  const win: RouterWindow & {
    entries: typeof entries;
    swipeBack: () => void;
    at: () => number;
    scrollByHand: (y: number) => void;
    hasSpareRoom: () => boolean;
  } = {
    entries,
    at: () => at,
    history: {
      get state() {
        return entries[at]!.state;
      },
      pushState: (state: unknown, _title: string, url?: string | URL | null) => {
        entries.splice(at + 1);
        entries.push({ ...entries[at]!, path: url ? String(url) : entries[at]!.path, state });
        at++;
      },
      replaceState: (state: unknown, _title: string, url?: string | URL | null) => {
        entries[at] = { ...entries[at]!, path: url ? String(url) : entries[at]!.path, state };
      },
      get scrollRestoration() {
        return entries[at]!.restoration;
      },
      set scrollRestoration(mode) {
        entries[at]!.restoration = mode;
      },
      back: () => go(-1),
      go: (steps?: number) => go(steps ?? 0),
    },
    location: {
      get pathname() {
        return entries[at]!.path;
      },
    },
    scrollY: 0,
    scrollTo: (_x, y) => {
      win.scrollY = y;
    },
    addEventListener: (type: string, listener: (event: PopStateEvent) => void) => {
      if (type === 'popstate') pop = listener;
      else rest = listener as () => void;
    },
    document: {
      documentElement: {
        toggleAttribute: (_name, isOn = false) => {
          hasSpareRoom = isOn;
          return isOn;
        },
      },
    },
    swipeBack: () => go(-1, true),
    scrollByHand: (y) => {
      win.scrollY = y;
      rest();
    },
    hasSpareRoom: () => hasSpareRoom,
    CSS: { supports: () => isIphone },
  };
  return win;
};

let win: ReturnType<typeof fakeWindow>;
let router: Router;
let motions: string[];
const start = (path = '/', isIphone = true) => {
  win = fakeWindow(path, isIphone);
  motions = [];
  router = createRouter(win, (motion, render, scroll) => {
    motions.push(motion);
    render();
    scroll();
  });
};
beforeEach(() => start());

const whoScrolls = () => win.entries.map(({ restoration }) => restoration);

/** The browser takes a picture of the old screen before it lets the app draw the new one. */
const startSlowly = (path: string) => {
  const drawings: (() => void)[] = [];
  win = fakeWindow(path);
  router = createRouter(win, (motion, render, scroll) => {
    const draw = () => {
      render();
      scroll();
    };
    if (motion === 'none') draw();
    else drawings.push(draw);
  });
  return () => {
    for (const draw of drawings.splice(0)) draw();
  };
};

test('whoever goes back before the new screen has appeared stays on the old one', () => {
  const drawAll = startSlowly('/mehr');
  router.push('/mehr/daten');
  win.history.back();
  drawAll();
  expect(win.location.pathname).toBe('/mehr');
  expect(router.place().path).toBe('/mehr');
});

test('a second tap before the new screen has appeared does not open it twice', () => {
  const drawAll = startSlowly('/mehr');
  router.push('/mehr/daten');
  router.push('/mehr/daten');
  drawAll();
  expect(router.place().path).toBe('/mehr/daten');
  win.history.back();
  drawAll();
  expect(router.place().path).toBe('/mehr');
});

describe('screens', () => {
  test('going back returns to the previous screen and its scroll position', () => {
    router.tab('/sammlung');
    win.scrollY = 1200;
    router.push('/sammlung/7');
    expect(router.place().path).toBe('/sammlung/7');
    expect(win.scrollY).toBe(0);
    router.back('/sammlung');
    expect(router.place().path).toBe('/sammlung');
    expect(win.scrollY).toBe(1200);
    expect(motions).toEqual(['none', 'forward', 'back']);
  });

  test('the edge swipe is not animated a second time, neither for a screen nor for a sheet', () => {
    router.push('/mehr/konto');
    win.swipeBack();
    expect(router.place().path).toBe('/');
    expect(motions).toEqual(['forward', 'none']);
    router.openSheet('edit');
    win.swipeBack();
    expect(router.place().sheets).toEqual([]);
    expect(motions.at(-1)).toBe('swiped');
  });

  test('are visible under the finger that drags the next one away, and yet the browser scrolls none of them', () => {
    // WebKit shows its picture of a screen when it is to scroll there itself, and does so after the event.
    router.push('/sammlung/7');
    router.openSheet('edit');
    expect(whoScrolls()).toEqual(['auto', 'auto', 'manual']);
    win.swipeBack();
    expect(whoScrolls().slice(0, 2)).toEqual(['auto', 'manual']);
    win.swipeBack();
    expect(whoScrolls()[0]).toBe('manual');
  });

  test('are never scrolled by other browsers, which decide that before the event', () => {
    start('/', false);
    router.push('/sammlung/7');
    router.openSheet('edit');
    expect(whoScrolls()).toEqual(['manual', 'manual', 'manual']);
  });

  test('come back to where one has scrolled in a mode, but not to where they lay below a sheet', () => {
    router.tab('/sammlung');
    router.openMode('auswahl');
    win.scrollY = 3000;
    router.push('/sammlung/7');
    router.back('/sammlung');
    expect(router.place()).toMatchObject({ path: '/sammlung', sheets: [] });
    expect(win.scrollY).toBe(3000);

    router.openMode('auswahl');
    router.openSheet('edit');
    win.scrollY = 0;
    router.push('/sammlung/7');
    router.back('/sammlung');
    expect(win.scrollY).toBe(3000);
  });

  test('know which one was opened from them last', () => {
    router.push('/sammlung/7');
    router.back('/');
    router.push('/sammlung/8');
    router.back('/');
    expect(router.openedFrom(router.place())).toBe('/sammlung/8');
  });

  test('an app that was started on a deep screen still has a way back', () => {
    start('/karte/pokemon/x/1');
    router.back('/sammlung');
    expect(router.place()).toMatchObject({ path: '/sammlung', index: 0 });
    expect(win.entries).toHaveLength(1);
  });
});

describe('tabs', () => {
  test('replace each other, whatever is open above them', () => {
    router.tab('/sammlung');
    router.push('/sammlung/7');
    router.openSheet('edit', { id: 7 });
    router.tab('/auswertung');
    expect(router.place()).toMatchObject({ path: '/auswertung', index: 0, sheets: [] });
    expect(win.at()).toBe(0);
  });

  test('keep their scroll position', () => {
    router.tab('/sammlung');
    win.scrollY = 800;
    router.tab('/auswertung');
    expect(win.scrollY).toBe(0);
    router.tab('/sammlung');
    expect(win.scrollY).toBe(800);
  });

  test('keep it also when they are left from a deeper screen', () => {
    router.tab('/sammlung');
    win.scrollY = 800;
    router.push('/sammlung/7');
    win.scrollY = 50;
    router.tab('/auswertung');
    router.tab('/sammlung');
    expect(win.scrollY).toBe(800);
  });

  test('scroll to the top when tapped twice', () => {
    router.tab('/sammlung');
    win.scrollY = 800;
    router.tab('/sammlung');
    expect(win.scrollY).toBe(0);
    expect(win.entries).toHaveLength(1);
  });

  test('lead to their root also when the same screen was opened from another tab', () => {
    router.push('/sammlung');
    router.tab('/sammlung');
    expect(router.place()).toMatchObject({ path: '/sammlung', index: 0, below: [] });
  });
});

describe('the tab bar of the phone', () => {
  beforeEach(() => {
    router.switchTab('/auswertung');
    win.scrollY = 300;
    router.push('/auswertung/a');
    router.push('/karte/a');
    win.scrollY = 700;
  });

  test('finds every tab as it was left, with the way back', () => {
    router.switchTab('/sammlung');
    expect(router.place()).toMatchObject({ path: '/sammlung', index: 0, below: [] });
    router.push('/sammlung/7');
    router.switchTab('/auswertung');
    expect(router.place()).toMatchObject({ path: '/karte/a', index: 2, sheets: [] });
    expect(win.scrollY).toBe(700);
    win.swipeBack();
    expect(router.place()).toMatchObject({ path: '/auswertung/a', index: 1 });
    router.back('/auswertung');
    expect(router.place()).toMatchObject({ path: '/auswertung', index: 0 });
    expect(win.scrollY).toBe(300);
    router.switchTab('/sammlung');
    expect(router.place()).toMatchObject({ path: '/sammlung/7', index: 1 });
  });

  test('never shows the tab one comes from under the finger that drags a screen away', () => {
    // The browser took its picture of the screens below while that tab was visible, and shows it at the same position.
    router.switchTab('/sammlung');
    router.push('/sammlung/7');
    router.push('/karte/b');
    router.switchTab('/mehr');
    router.switchTab('/sammlung');
    expect(router.place().path).toBe('/karte/b');
    expect(win.entries.map(({ restoration }) => restoration)).toEqual(['manual', 'manual', 'manual']);
    expect(win.scrollY).toBe(1);
    expect(win.hasSpareRoom()).toBe(true);
    win.scrollByHand(250);
    expect(win.scrollY).toBe(250);
    win.scrollByHand(0);
    expect(win.scrollY).toBe(1);

    win.swipeBack();
    expect(router.place().path).toBe('/sammlung/7');
    expect(win.scrollY).toBe(1);

    win.swipeBack();
    expect(router.place().path).toBe('/sammlung');
    expect(win.scrollY).toBe(0);
    expect(win.hasSpareRoom()).toBe(false);
    router.push('/sammlung/8');
    expect(win.scrollY).toBe(0);
  });

  test('leaves a screen where it was when the picture was taken somewhere else', () => {
    router.switchTab('/mehr');
    router.switchTab('/auswertung');
    expect(win.scrollY).toBe(700);
    win.scrollByHand(0);
    expect(win.scrollY).toBe(1);
  });

  test('leads to the root on a second tap, and what was open above it is gone', () => {
    const { key } = router.place();
    router.switchTab('/auswertung');
    expect(router.place()).toMatchObject({ path: '/auswertung', index: 0 });
    expect(win.scrollY).toBe(300);
    expect(router.holds(key)).toBe(false);
    router.switchTab('/auswertung');
    expect(win.scrollY).toBe(0);
  });

  test('knows a screen by the address it has now, and not its sheets', () => {
    router.back('/auswertung');
    router.rename('/auswertung/b');
    router.openSheet('filter');
    router.switchTab('/mehr');
    router.switchTab('/auswertung');
    expect(router.place()).toMatchObject({ path: '/auswertung/b', index: 1, sheets: [] });
    expect(win.location.pathname).toBe('/auswertung/b');
  });

  test('can start a tab anew without losing the other ones', () => {
    router.switchTab('/scannen');
    router.push('/sammlung/7');
    router.switchTab('/mehr');
    router.switchTab('/scannen', true);
    expect(router.place()).toMatchObject({ path: '/scannen', index: 0 });
    router.switchTab('/auswertung');
    expect(router.place()).toMatchObject({ path: '/karte/a', index: 2 });
  });
});

test('a screen knows the ones it was opened from', () => {
  router.tab('/auswertung');
  router.push('/karte/a');
  router.openSheet('add');
  router.push('/karte/b');
  expect(router.place().below.map(({ path }) => path)).toEqual(['/auswertung', '/karte/a']);
  win.swipeBack();
  expect(router.place().below.map(({ path }) => path)).toEqual(['/auswertung']);
});

describe('a form that was closed too early', () => {
  test('opens again with its sheets on the screen where it was', () => {
    router.push('/sammlung/7');
    win.scrollY = 300;
    router.openSheet('list');
    router.openSheet('edit', { id: 7 });
    const was = router.place();
    router.closeSheet();
    router.reopen(was);
    expect(router.place()).toMatchObject({ index: 3, key: was.key, sheets: was.sheets });
    expect(win.scrollY).toBe(300);
    router.closeSheet(2);
    expect(router.place()).toMatchObject({ path: '/sammlung/7', index: 1, sheets: [] });
  });

  test('comes back when a sheet is open again by then, also the same one, which closes for it', () => {
    router.push('/sammlung/7');
    router.openSheet('list');
    router.openSheet('edit', { id: 7 });
    const was = router.place();
    router.closeSheet();
    router.openSheet('edit', { id: 7 });
    router.openSheet('colours');
    const steps: string[][] = [];
    router.subscribe(() => steps.push(router.place().sheets.map(({ name }) => name)));
    router.reopen(was);
    // Closed in between, so that the form starts anew.
    expect(steps).toEqual([['list'], ['list', 'edit']]);
    expect(router.place()).toMatchObject({ index: 3, key: was.key });
    expect(router.place().sheets[1]).toBe(was.sheets[1]);
    router.closeSheet(2);
    expect(router.place()).toMatchObject({ path: '/sammlung/7', index: 1, sheets: [] });
  });

  test('comes with its screen when one is somewhere else by now, as that was left', () => {
    router.push('/sammlung/7');
    win.scrollY = 300;
    router.openSheet('edit', { id: 7 });
    const was = router.place();
    router.tab('/mehr');
    expect(router.holds(was.key)).toBe(false);
    router.reopen(was);
    expect(router.place()).toMatchObject({ path: '/sammlung/7', index: 2, key: was.key, sheets: was.sheets });
    expect(win.scrollY).toBe(300);
    router.closeSheet();
    router.back('/');
    expect(router.place().path).toBe('/mehr');
  });

  test('is shown in its tab when its screen is still open there', () => {
    router.switchTab('/sammlung');
    router.push('/suchen/eigene');
    const was = router.place();
    router.switchTab('/mehr');
    router.push('/mehr/daten');
    router.reopen(was);
    expect(router.place()).toMatchObject({ path: '/suchen/eigene', index: 1, key: was.key });
    router.switchTab('/mehr');
    expect(router.place().path).toBe('/mehr/daten');
  });
});

test('after a reload the way back, the other tabs and the scroll positions are still there', () => {
  const memory = createMemory();
  const show = (_motion: string, render: () => void, scroll: () => void) => {
    render();
    scroll();
  };
  const load = () => createRouter(win, show, memory);
  router = load();
  router.switchTab('/sammlung');
  win.scrollY = 800;
  router.push('/sammlung/7');
  router.switchTab('/suchen');
  win.scrollY = 90;
  router.noteScroll();
  router = load();
  expect(router.scrollOf(router.place())).toBe(90);
  router.switchTab('/sammlung');
  router.back('/');
  expect(router.place().path).toBe('/sammlung');
  expect(win.scrollY).toBe(800);
});

test('two quick taps on tabs do not lead out of the app', () => {
  router.push('/sammlung/7');
  // The browser takes a moment to go back.
  const { go } = win.history;
  const steps: number[] = [];
  win.history.go = (count = 0) => void steps.push(count);
  router.tab('/mehr');
  router.tab('/sammlung');
  expect(steps).toEqual([-1]);
  go(-1);
  expect(router.place()).toMatchObject({ path: '/sammlung', index: 0 });
});

describe('sheets', () => {
  test('close with the back gesture and leave the screen where it was', () => {
    win.scrollY = 300;
    router.openSheet('filter');
    expect(router.place().sheets).toEqual([{ name: 'filter', data: undefined }]);
    win.swipeBack();
    expect(router.place().sheets).toEqual([]);
    expect(win.scrollY).toBe(300);
  });

  test('close one after the other', () => {
    router.openSheet('edit', { id: 7 });
    router.openSheet('confirm');
    router.closeSheet();
    expect(router.place().sheets).toEqual([{ name: 'edit', data: { id: 7 } }]);
    router.closeSheet();
    router.closeSheet();
    expect(router.place()).toMatchObject({ path: '/', index: 0, sheets: [] });
  });

  test('that are told to close twice in the same moment go back once', () => {
    router.push('/sammlung');
    router.openSheet('selection');
    router.openSheet('edit');
    const { go } = win.history;
    const steps: number[] = [];
    // The browser takes a moment to go back.
    win.history.go = (count = 0) => void steps.push(count);
    router.closeSheet(2);
    router.closeSheet();
    expect(steps).toEqual([-2]);
    go(-2);
    expect(router.place()).toMatchObject({ path: '/sammlung', index: 1, sheets: [] });
    router.openSheet('edit');
    router.closeSheet();
    expect(steps).toEqual([-2, -1]);
  });

  test('with several pages close in one step', () => {
    router.openSheet('filter');
    router.openSheet('filter', { field: 'lang' });
    router.closeSheet(2);
    expect(router.place()).toMatchObject({ path: '/', index: 0, sheets: [] });
    router.closeSheet(2);
    expect(win.at()).toBe(0);
  });

  test('can move on to something else, from any of their pages', () => {
    router.openSheet('list');
    router.openSheet('photo', { id: 1 });
    router.exchangeSheet({ id: 2 });
    expect(router.place().sheets).toEqual([{ name: 'list' }, { name: 'photo', data: { id: 2 } }]);
    router.openSheet('photo', { id: 2, page: 'search' });
    router.openSheet('photo', { id: 2, page: 'manual' });
    router.exchangeSheet({ id: 3 }, 2);
    expect(router.place().sheets).toEqual([{ name: 'list' }, { name: 'photo', data: { id: 3 } }]);
    win.swipeBack();
    expect(router.place().sheets).toEqual([{ name: 'list' }]);
  });

  test('make room for a screen that is opened from them', () => {
    win.scrollY = 300;
    router.openSheet('add');
    router.push('/karte/a');
    router.back('/');
    expect(router.place()).toMatchObject({ path: '/', sheets: [] });
    expect(win.scrollY).toBe(300);
  });

  test('hold the page, so another screen appears at once instead of travelling', () => {
    router.openSheet('edit');
    router.push('/sets');
    expect(motions.at(-1)).toBe('none');
    router.push('/sets/a');
    expect(motions.at(-1)).toBe('forward');
  });

  test('are gone after a reload', () => {
    router.openSheet('edit');
    const again = createRouter(win, (_motion, render) => render());
    expect(again.place()).toMatchObject({ path: '/', sheets: [] });
  });

  test('leave no step behind that goes back to nothing after a reload', () => {
    router.push('/sammlung/7');
    router.openSheet('edit');
    router.openSheet('edit');
    const again = createRouter(win, (_motion, render) => render());
    expect(again.place()).toMatchObject({ path: '/sammlung/7', index: 1, sheets: [] });
    again.back('/sammlung');
    expect(again.place()).toMatchObject({ path: '/', index: 0, sheets: [] });
  });
});

describe('a screen that has done its job', () => {
  beforeEach(() => {
    start('/sammlung');
    router.push('/sammlung/7');
    win.scrollY = 300;
    router.push('/suchen/fuer/7');
    router.openSheet('assign');
  });

  test('leads back to the screen it was opened for', () => {
    router.finish('/sammlung/7', '/sammlung/7');
    expect(router.place()).toMatchObject({ path: '/sammlung/7', index: 1, sheets: [] });
    expect(win.scrollY).toBe(300);
  });

  test('travels back when no sheet is open', () => {
    router.closeSheet();
    router.finish('/sammlung/7', '/sammlung/7');
    expect(motions.at(-1)).toBe('back');
  });

  test('takes a screen along that no longer has anything to show', () => {
    router.finish('/sammlung/9', '/sammlung/7');
    expect(router.place()).toMatchObject({ path: '/sammlung/9', index: 1, sheets: [] });
    expect(win.scrollY).toBe(0);
    router.back('/sammlung');
    expect(router.place()).toMatchObject({ path: '/sammlung', index: 0 });
  });

  test('leaves any other screen below it where it is', () => {
    router.finish('/sammlung/9', '/sammlung/8');
    expect(router.place()).toMatchObject({ path: '/sammlung/9', index: 2 });
    // The browser took its picture of that screen while the one that is done was visible.
    expect(win.scrollY).toBe(1);
    win.swipeBack();
    expect(router.place().path).toBe('/sammlung/7');
  });

  test('gives way when there is nothing below it', () => {
    start('/suchen/fuer/7');
    router.openSheet('assign');
    router.finish('/sammlung/9', '/sammlung/7');
    expect(router.place()).toMatchObject({ path: '/sammlung/9', index: 0, sheets: [] });
    start('/suchen/fuer/7');
    router.finish('/sammlung/9', '/sammlung/7');
    expect(router.place()).toMatchObject({ path: '/sammlung/9', index: 0 });
  });
});

describe('a screen that describes itself with its address', () => {
  test('stays as it is when the address changes, with its sheets and its scroll position', () => {
    router.push('/report/a');
    win.scrollY = 300;
    router.openSheet('filter');
    const { key } = router.place();
    router.rename('/report/b');
    expect(router.place()).toMatchObject({ path: '/report/b', key, sheets: [{ name: 'filter' }] });
    expect(win.scrollY).toBe(300);
    expect(motions.at(-1)).toBe('none');
  });

  test('keeps the new address when the sheet above it closes', () => {
    router.push('/report/a');
    router.openSheet('filter');
    router.rename('/report/b');
    router.closeSheet();
    expect(router.place()).toMatchObject({ path: '/report/b', sheets: [] });
    expect(win.location.pathname).toBe('/report/b');
  });

  test('keeps it as well when the browser refuses to write it at once', () => {
    router.push('/report/a');
    const { replaceState } = win.history;
    win.history.replaceState = () => {
      throw new DOMException('Too many calls', 'SecurityError');
    };
    router.rename('/report/b');
    win.history.replaceState = replaceState;
    expect(router.place().path).toBe('/report/b');
    router.push('/sammlung/7');
    win.swipeBack();
    expect(router.place().path).toBe('/report/b');
    expect(win.location.pathname).toBe('/report/b');
  });

  test('has no say any more once another screen is on its way', () => {
    win = fakeWindow('/report/a');
    let render = () => {};
    router = createRouter(win, (_motion, next) => {
      render = next;
    });
    router.push('/sammlung/7');
    router.rename('/report/b');
    render();
    expect(router.place().path).toBe('/sammlung/7');
    expect(win.location.pathname).toBe('/sammlung/7');
  });
});

describe('the way back over several screens', () => {
  const isRoot = (path: string) => path === '/report';

  test('ends at the nearest one that fits, where it was scrolled to', () => {
    router.push('/report');
    win.scrollY = 700;
    router.push('/report/pokemon');
    router.push('/report/pokemon/set');
    router.backTo(isRoot, '/report');
    expect(router.place()).toMatchObject({ path: '/report', index: 1 });
    expect(win.scrollY).toBe(700);
    expect(motions.slice(-1)).toEqual(['back']);
    router.back('/');
    expect(router.place()).toMatchObject({ path: '/', index: 0 });
  });

  test('knows a screen by the address it has now', () => {
    router.push('/report/old');
    router.rename('/report');
    router.push('/report/pokemon');
    router.backTo(isRoot, '/never');
    expect(router.place()).toMatchObject({ path: '/report', index: 1 });
  });

  test('ends at the lowest screen, which gives way, when the app was started above the one that fits', () => {
    start('/report/pokemon');
    router.push('/report/pokemon/set');
    router.backTo(isRoot, '/report');
    expect(router.place()).toMatchObject({ path: '/report', index: 0 });
    start('/report/pokemon');
    router.backTo(isRoot, '/report');
    expect(router.place()).toMatchObject({ path: '/report', index: 0 });
    expect(win.entries).toHaveLength(1);
  });
});

describe('addresses', () => {
  test('match with parameters', () => {
    expect(matchPath('/', '/')).toEqual({});
    expect(matchPath('/sammlung/:id', '/sammlung/42')).toEqual({ id: '42' });
    expect(matchPath('/sammlung/:id', '/sammlung')).toBe(null);
    expect(matchPath('/sammlung', '/sammlung/42')).toBe(null);
  });
  test('carry print keys unchanged', () => {
    const key = 'pokemon/german/perfect-order/012?ä%';
    expect(matchPath('/karte/*key', cardPath(key))).toEqual({ key });
    expect(matchPath('/karte/*key', '/karte')).toBe(null);
  });
});
