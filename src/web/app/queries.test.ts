import { expect, test, vi } from 'vitest';
import type { Settings } from '#shared/api.ts';
import { bootstrap, type Call, fakeServer, refusal, settings } from '../testing.tsx';
import {
  bootstrapQuery,
  collectionQuery,
  historyQuery,
  queryClient,
  type SettingsChange,
  saveSettings,
} from './queries.ts';

const shown = (): Settings => queryClient.getQueryData(bootstrapQuery.queryKey)!.settings;
const start = () => queryClient.setQueryData(bootstrapQuery.queryKey, bootstrap);

/** Answers like the real server: with all settings after the change. */
const saving = () => {
  let saved = settings;
  return ({ body }: Call): Settings => {
    const { factors, ...rest } = body as SettingsChange;
    const percent = { ...saved.factors.percent, ...factors?.percent };
    saved = { ...saved, ...rest, factors: { ...saved.factors, ...factors, percent } } as Settings;
    return saved;
  };
};

test('a changed setting shows before the server answers, and only the change is sent', async () => {
  const save = saving();
  const answer = Promise.withResolvers<void>();
  const server = fakeServer({ 'PATCH /api/settings': (call: Call) => answer.promise.then(() => save(call)) });
  start();
  const done = saveSettings({ preferredLang: { pokemon: 'ja' } });
  expect(shown().preferredLang).toEqual({ pokemon: 'ja', cyberpunk: 'en' });
  answer.resolve();
  await done;
  expect(server.sent('PATCH /api/settings').map(({ body }) => body)).toEqual([{ preferredLang: { pokemon: 'ja' } }]);
});

test('a refusal takes back its own change and no other', async () => {
  const save = saving();
  const server = fakeServer({
    'PATCH /api/settings': (call: Call) =>
      call.body.factors ? refusal(400, 'bad-request', 'Das geht nicht.') : save(call),
  });
  start();
  const results = await Promise.allSettled([
    saveSettings({ theme: 'dark' }),
    saveSettings({ factors: { percent: { GD: 60 } } }),
    saveSettings({ keepPhotos: false }),
  ]);
  expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  expect(shown()).toEqual({ ...settings, theme: 'dark', keepPhotos: false });
  expect(server.sent('PATCH /api/settings')).toHaveLength(3);
});

test('of two quick changes to the same setting the second one stays', async () => {
  const save = saving();
  const first = Promise.withResolvers<void>();
  const server = fakeServer({
    'PATCH /api/settings': async (call: Call) => {
      if (call.body.theme === 'dark') await first.promise;
      return save(call);
    },
  });
  start();
  const both = [saveSettings({ theme: 'dark' }), saveSettings({ theme: 'light' })];
  expect(shown().theme).toBe('light');
  // The second one waits, so the server cannot get them in the wrong order.
  await vi.waitFor(() => expect(server.sent('PATCH /api/settings')).toHaveLength(1));
  first.resolve();
  await Promise.all(both);
  expect(shown().theme).toBe('light');
});

test('an answer from before the change does not bring the old value back', async () => {
  const old = Promise.withResolvers<void>();
  fakeServer({ 'PATCH /api/settings': saving(), 'GET /api/bootstrap': () => old.promise.then(() => bootstrap) });
  start();
  const running = queryClient.fetchQuery({ ...bootstrapQuery, staleTime: 0 }).catch(() => {});
  await saveSettings({ theme: 'dark' });
  old.resolve();
  await running;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(shown().theme).toBe('dark');
});

test('deductions change values, so the collection and its history are fetched again', async () => {
  fakeServer({ 'PATCH /api/settings': saving() });
  start();
  queryClient.setQueryData(collectionQuery.queryKey, { day: '2026-12-29', rows: [], etag: null });
  queryClient.setQueryData(historyQuery(null).queryKey, []);
  const outdated = () =>
    [collectionQuery.queryKey, historyQuery(null).queryKey].map((key) => queryClient.getQueryState(key)!.isInvalidated);
  await saveSettings({ theme: 'dark' });
  expect(outdated()).toEqual([false, false]);
  await saveSettings({ factors: { on: true } });
  expect(outdated()).toEqual([true, true]);
});
