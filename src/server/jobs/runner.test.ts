import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { snapshotDay } from '../collection/snapshot.ts';
import { priceFileUrl } from '../prices/cardmarket.ts';
import { runAssets, runFingerprints } from '../scan/jobs.ts';
import { type TestContext, TODAY, testContext } from '../testing.ts';
import { createJobs } from './runner.ts';
import { type FakeInternet, fakeInternet } from './testing.ts';
import type { Jobs } from './types.ts';

// Other features' work, replaced to see when it is asked for.
vi.mock('../scan/jobs.ts', () => ({ runAssets: vi.fn(), runFingerprints: vi.fn() }));
vi.mock('../collection/snapshot.ts', () => ({ snapshotDay: vi.fn() }));
const assets = vi.mocked(runAssets);
const fingerprints = vi.mocked(runFingerprints);
const snapshot = vi.mocked(snapshotDay);

let ctx: TestContext;
let folder: string;
let jobs: Jobs;
beforeEach(async () => {
  ctx = await testContext();
  folder = mkdtempSync(path.join(os.tmpdir(), 'kartei-child-'));
  assets.mockReset().mockResolvedValue('Alles da.');
  fingerprints.mockReset().mockResolvedValue('Nichts zu tun.');
  snapshot.mockReset();
});
afterEach(async () => {
  await jobs?.stop();
  ctx.close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

/** A child process with the given behaviour once it has received its task. */
const child = (behaviour: string): string => {
  const file = path.join(folder, `child-${Math.random().toString(36).slice(2)}.mjs`);
  writeFileSync(
    file,
    `const send = (m) => process.send(m);
     process.on('disconnect', () => process.exit());
     process.on('message', async (task) => { ${behaviour} });`,
  );
  return file;
};
const start = (behaviour: string, silenceMs?: number) => {
  jobs = createJobs(ctx, { childFile: child(behaviour), silenceMs });
  return jobs;
};
const DONE = `send({ type: 'result', ok: true, message: 'Fertig: ' + task.kind + ' ' + task.game, changed: true });`;
const state = (id: string) => jobs.states().find((job) => job.id === id);
const saved = (id: string) => ctx.db.prepare('SELECT * FROM main.job WHERE id = ?').get(id);

describe('queue', () => {
  test('runs one job at a time in order and joins a job that is already waiting or running', async () => {
    const order: string[] = [];
    let release = () => {};
    assets.mockImplementation(async () => {
      order.push('assets');
      await new Promise<void>((done) => {
        release = done;
      });
      return 'Alles da.';
    });
    fingerprints.mockImplementation(async () => {
      order.push('fingerprints');
      return 'Nichts zu tun.';
    });
    jobs = createJobs(ctx);
    const first = jobs.run('assets');
    const second = jobs.run('fingerprints');
    expect(jobs.run('assets')).toBe(first);
    expect(jobs.run('fingerprints')).toBe(second);
    await vi.waitFor(() => expect(order).toEqual(['assets']));
    expect([state('assets')?.state, state('fingerprints')?.state]).toEqual(['running', 'waiting']);
    release();
    expect(await first).toEqual({ ok: true, message: 'Alles da.' });
    await second;
    expect(order).toEqual(['assets', 'fingerprints']);
  });

  test('refuses unknown jobs', async () => {
    jobs = createJobs(ctx);
    expect(await jobs.run('prices:nothing')).toEqual({ ok: false, message: 'Diese Aufgabe gibt es nicht.' });
    expect(jobs.states()).toEqual([]);
  });

  test('shows its progress', async () => {
    let release = () => {};
    assets.mockImplementation(async (_ctx, report) => {
      report(0.4, 'Modell wird geladen');
      await new Promise<void>((done) => {
        release = done;
      });
      return 'Alles da.';
    });
    jobs = createJobs(ctx);
    const run = jobs.run('assets');
    await vi.waitFor(() =>
      expect(state('assets')).toMatchObject({
        state: 'running',
        progress: 0.4,
        message: 'Modell wird geladen',
        finishedAt: null,
      }),
    );
    release();
    await run;
    expect(state('assets')).toMatchObject({ state: 'done', message: 'Alles da.' });
  });
});

describe('child process', () => {
  test('gets its task, reports progress and hands over the result', async () => {
    start(`
      // Under "node --watch" Node itself sends such messages.
      send({ 'watch:require': ['file.js'] });
      send({ type: 'progress', part: 0.5, message: 'Halb' });
      send({ type: 'note', message: 'Hinweis' });
      ${DONE}`);
    const run = jobs.run('prices:cyberpunk');
    expect(await run).toEqual({ ok: true, message: 'Fertig: prices cyberpunk' });
    expect(state('prices:cyberpunk')).toMatchObject({ state: 'done' });
    expect(saved('prices:cyberpunk')).toMatchObject({ state: 'done', day: TODAY });
  });

  test('a crash, a failure and a hang end in failed, and the next job runs', async () => {
    start(
      `if (task.game === 'cyberpunk') { ${DONE} return; }
       if (task.kind === 'prices') process.exit(7);
       send({ type: 'result', ok: false, message: 'Quelle nicht erreichbar.', changed: false });`,
    );
    expect(await jobs.run('prices:pokemon')).toEqual({ ok: false, message: 'Die Aufgabe wurde unerwartet beendet.' });
    expect(await jobs.run('catalog:pokemon')).toEqual({ ok: false, message: 'Quelle nicht erreichbar.' });
    expect(state('prices:pokemon')?.state).toBe('failed');
    expect(snapshot).not.toHaveBeenCalled();
    expect((await jobs.run('prices:cyberpunk')).ok).toBe(true);
  });

  test('is ended when it gives no sign of life for too long, but not while it does', async () => {
    start(
      `if (task.kind === 'prices') return;
       for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 300)); send({ type: 'alive' }); }
       ${DONE}`,
      1200,
    );
    expect(await jobs.run('prices:pokemon')).toEqual({
      ok: false,
      message: 'Die Aufgabe hat nicht mehr reagiert und wurde abgebrochen.',
    });
    expect((await jobs.run('catalog:pokemon')).ok).toBe(true);
  });

  test('a missing program file harms nothing', async () => {
    jobs = createJobs(ctx, { childFile: path.join(folder, 'missing.mjs') });
    expect((await jobs.run('prices:pokemon')).ok).toBe(false);
  });
});

describe('job in the server process', () => {
  test('that throws or hangs ends in failed', async () => {
    assets.mockRejectedValue(Object.assign(new Error('no space left'), { code: 'ENOSPC' }));
    fingerprints.mockImplementation(() => new Promise(() => {}));
    jobs = createJobs(ctx, { silenceMs: 100 });
    expect(await jobs.run('assets')).toEqual({ ok: false, message: 'Der Speicherplatz reicht nicht aus.' });
    expect((await jobs.run('fingerprints')).message).toContain('nicht mehr reagiert');
    expect((await jobs.run('backup')).ok).toBe(true);
  });
});

describe('follow-up work', () => {
  test('a new catalogue reloads the recognition and looks for new pictures', async () => {
    const reload = vi.fn(async () => {});
    ctx.recogniser.reload = reload;
    start(DONE);
    await jobs.run('catalog:pokemon');
    await vi.waitFor(() => expect(state('fingerprints')?.state).toBe('done'));
    expect(reload).toHaveBeenCalledTimes(1);
    // It may have other names and prices for the cards of the collection.
    expect(snapshot).toHaveBeenCalledWith(expect.anything(), TODAY);
  });

  test('an unchanged catalogue does not', async () => {
    const reload = vi.fn(async () => {});
    ctx.recogniser.reload = reload;
    start(`send({ type: 'result', ok: true, message: 'Aktuell.', changed: false });`);
    await jobs.run('catalog:pokemon');
    expect(reload).not.toHaveBeenCalled();
    expect(state('fingerprints')).toBeUndefined();
    expect(snapshot).not.toHaveBeenCalled();
  });

  test('new models do both as well, but not after a failed download', async () => {
    const reload = vi.fn(async () => {});
    ctx.recogniser.reload = reload;
    assets.mockRejectedValueOnce(new Error('github.com ist nicht erreichbar.'));
    jobs = createJobs(ctx);
    await jobs.run('assets');
    expect(reload).not.toHaveBeenCalled();
    expect(state('fingerprints')).toBeUndefined();
    await jobs.run('assets');
    expect(reload).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(state('fingerprints')?.state).toBe('done'));
  });

  test('the backup ends the work of a day, then new pictures get their turn', async () => {
    jobs = createJobs(ctx);
    await jobs.run('backup');
    await vi.waitFor(() => expect(state('fingerprints')?.state).toBe('done'));
  });

  test('new prices write today’s values, and a failure there does not spoil the job', async () => {
    snapshot.mockImplementation(() => {
      throw new Error('broken on purpose');
    });
    start(DONE);
    expect((await jobs.run('prices:pokemon')).ok).toBe(true);
    expect(snapshot).toHaveBeenCalledWith(expect.anything(), TODAY);
  });
});

describe('stop and restart', () => {
  test('ends the running child quickly, starts nothing new and shows the interruption after the restart', async () => {
    start(`send({ type: 'progress', part: 0.1, message: 'Läuft' });`);
    const running = jobs.run('catalog:pokemon');
    const waiting = jobs.run('prices:pokemon');
    await vi.waitFor(() => expect(state('catalog:pokemon')?.message).toBe('Läuft'), 5000);
    const began = performance.now();
    await jobs.stop();
    expect(performance.now() - began).toBeLessThan(3000);
    expect((await running).ok).toBe(false);
    expect((await waiting).ok).toBe(false);
    expect((await jobs.run('backup')).ok).toBe(false);
    jobs = createJobs(ctx);
    expect(state('catalog:pokemon')).toMatchObject({
      state: 'failed',
      message: 'Durch das Beenden von Kartei unterbrochen.',
    });
    expect(state('prices:pokemon')).toBeUndefined();
  });

  test('a job that was running when the server was killed is shown as interrupted, results survive', async () => {
    jobs = createJobs(ctx);
    await jobs.run('assets');
    ctx.db
      .prepare(`INSERT INTO main.job VALUES ('prices:pokemon', 'running', NULL, '2026-12-27', '2026-12-29T03:30:00Z')`)
      .run();
    jobs = createJobs(ctx);
    expect(state('assets')).toMatchObject({ state: 'done', message: 'Alles da.' });
    expect(state('prices:pokemon')).toMatchObject({ state: 'failed', message: 'Durch einen Neustart unterbrochen.' });
    expect(saved('prices:pokemon')).toMatchObject({ state: 'failed', day: '2026-12-27' });
  });

  test('a job that ignores the stop does not hold it up or write afterwards', async () => {
    let release = () => {};
    assets.mockImplementation(async (_ctx, report) => {
      await new Promise<void>((done) => {
        release = done;
      });
      report(1, 'zu spät');
      return 'zu spät';
    });
    jobs = createJobs(ctx);
    const run = jobs.run('assets');
    await vi.waitFor(() => expect(state('assets')?.state).toBe('running'));
    const began = performance.now();
    await jobs.stop();
    expect(performance.now() - began).toBeLessThan(3000);
    release();
    await run;
    expect(state('assets')?.message).toBe('Durch das Beenden von Kartei unterbrochen.');
  });
});

describe('the real child process', () => {
  let web: FakeInternet;
  beforeEach(async () => {
    web = await fakeInternet();
    // Sends every request of the child to the local server and gives the first game a price source.
    const preload = path.join(folder, 'offline.mjs');
    writeFileSync(
      preload,
      `import { GAMES } from '${new URL('../../games/index.ts', import.meta.url).href}';
       GAMES[0].prices = { cardmarket: { game: 6, alt: '-holo' }, tcgplayer: null };
       const real = globalThis.fetch;
       globalThis.fetch = (url, options) => real('${web.origin}/' + encodeURIComponent(String(url)), options);`,
    );
    vi.stubEnv('NODE_OPTIONS', `--import=${pathToFileURL(preload).href}`);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await web.close();
  });

  test('stores prices while the server goes on reading', async () => {
    web.pages.set(
      priceFileUrl(6),
      JSON.stringify({
        version: 1,
        createdAt: '2026-12-29T02:44:54+0100',
        priceGuides: [{ idProduct: 4711, trend: 5, avg7: 5, avg30: 5, avg: 5, low: 1 }],
      }),
    );
    jobs = createJobs(ctx);
    expect(await jobs.run('prices:pokemon')).toEqual({
      ok: true,
      message: '1 Preise vom 29.12.2026 übernommen.',
    });
    expect(ctx.db.prepare('SELECT value FROM cat.price WHERE product = 4711').pluck().get()).toBe(500);
  }, 20_000);

  test('explains in German when the source is missing', async () => {
    jobs = createJobs(ctx);
    const outcome = await jobs.run('catalog:pokemon');
    expect(outcome.ok).toBe(false);
    expect(outcome.message).toMatch(/Katalog|antwortet mit Fehler/);
  }, 20_000);
});
