import { beforeEach, expect, test, vi } from 'vitest';

/** The page is loaded anew. */
const load = async () => {
  vi.resetModules();
  return import('./memory.ts');
};
const leave = () => dispatchEvent(new Event('pagehide'));

beforeEach(() => sessionStorage.clear());

test('what a screen remembers outlasts a reload', async () => {
  const { remembered, beforeSaving } = await load();
  const kept = remembered<unknown>('kept');
  kept.set('a/filters', [{ field: 'lang', op: 'in', values: ['ko', null] }]);
  kept.set('a/folded', new Set(['de', 'en']));
  beforeSaving.on(() => kept.set('a/last', 7));
  leave();
  const again = await load();
  expect(again.remembered('kept')).toEqual(kept);
  expect(again.remembered('something new')).toEqual(new Map());
});

test('it is gone when it was to be forgotten', async () => {
  (await load()).remembered('kept').set('a/search', 'glurak');
  leave();
  const { remembered, forgetScreens } = await load();
  const kept = remembered('kept');
  expect(kept.size).toBe(1);
  forgetScreens();
  leave();
  expect((await load()).remembered('kept').size).toBe(0);
});

test('an entry nobody can read does not keep the app from starting', async () => {
  sessionStorage.setItem('kartei-window', '{"kept":');
  expect((await load()).remembered('kept').size).toBe(0);
});
