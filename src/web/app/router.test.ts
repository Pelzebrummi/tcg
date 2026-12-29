import { beforeEach, describe, expect, test } from 'vitest';
import { cardPath, createRouter, matchPath, type Router, type RouterWindow } from './router.ts';

/** A browser history that works immediately, with a scroll position. */
const fakeWindow = (path = '/') => {
  const entries: { path: string; state: unknown }[] = [{ path, state: null }];
  let at = 0;
  let pop: (event: PopStateEvent) => void = () => {};
  const go = (steps: number, hasUAVisualTransition = false) => {
    at = Math.max(0, Math.min(entries.length - 1, at + steps));
    pop({ state: entries[at]!.state, hasUAVisualTransition } as PopStateEvent);
  };
  const win: RouterWindow & { entries: typeof entries; swipeBack: () => void; at: () => number } = {
    entries,
    at: () => at,
    history: {
      get state() {
        return entries[at]!.state;
      },
      pushState: (state: unknown, _title: string, url?: string | URL | null) => {
        entries.splice(at + 1);
        entries.push({ path: url ? String(url) : entries[at]!.path, state });
        at++;
      },
      replaceState: (state: unknown, _title: string, url?: string | URL | null) => {
        entries[at] = { path: url ? String(url) : entries[at]!.path, state };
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
    addEventListener: (_type, listener) => {
      pop = listener;
    },
    swipeBack: () => go(-1, true),
  };
  return win;
};

let win: ReturnType<typeof fakeWindow>;
let router: Router;
let motions: string[];
const start = (path = '/') => {
  win = fakeWindow(path);
  motions = [];
  router = createRouter(win, (motion, render, scroll) => {
    motions.push(motion);
    render();
    scroll();
  });
};
beforeEach(() => start());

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

  test('the edge swipe is not animated a second time', () => {
    router.push('/mehr/konto');
    win.swipeBack();
    expect(router.place().path).toBe('/');
    expect(motions).toEqual(['forward', 'none']);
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
});

test('a screen belongs to the tab it was opened from', () => {
  router.tab('/auswertung');
  router.push('/karte/a');
  router.push('/karte/b');
  expect(router.place().tab).toBe('/auswertung');
  win.swipeBack();
  expect(router.place()).toMatchObject({ path: '/karte/a', tab: '/auswertung' });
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

  test('with several pages close in one step', () => {
    router.openSheet('filter');
    router.openSheet('filter', { field: 'lang' });
    router.closeSheet(2);
    expect(router.place()).toMatchObject({ path: '/', index: 0, sheets: [] });
    router.closeSheet(2);
    expect(win.at()).toBe(0);
  });

  test('make room for a screen that is opened from them', () => {
    win.scrollY = 300;
    router.openSheet('add');
    router.push('/karte/a');
    router.back('/');
    expect(router.place()).toMatchObject({ path: '/', sheets: [] });
    expect(win.scrollY).toBe(300);
  });

  test('are gone after a reload', () => {
    router.openSheet('edit');
    const again = createRouter(win, (_motion, render) => render());
    expect(again.place()).toMatchObject({ path: '/', sheets: [] });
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
