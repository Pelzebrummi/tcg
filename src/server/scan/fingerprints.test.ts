import { readdirSync, readFileSync } from 'node:fs';
import type { RequestListener } from 'node:http';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { openCatalogDb } from '../db/open.ts';
import { badRequest, HttpError } from '../http.ts';
import { type FakeInternet, fakeInternet } from '../jobs/testing.ts';
import { type TestContext, testContext } from '../testing.ts';
import { DIM } from './engine/fingerprint.ts';
import { knownImages, loadGallery, writeGallery } from './engine/gallery.ts';
import { readNewPictures } from './fingerprints.ts';

/** The pictures of the cards in the sample catalogue, newest set first. Its sealed products have pictures as well. */
const NEWEST_FIRST = ['715054', '715168', '714100', 'aa01', 'aa12', 'aa120', 'aa86', 'cc12', 'bb12'];
const DAY = 86_400_000;

let ctx: TestContext;
let web: FakeInternet;
let time: number;
let reload: ReturnType<typeof vi.fn<() => Promise<void>>>;
let progress: string[];

const address = (image: string) => `https://pictures.example.org/480/${image}`;
const vector = (text: string) => new Int8Array(DIM).fill(text.charCodeAt(text.length - 1));

beforeEach(async () => {
  web = await fakeInternet();
  time = Date.parse('2026-12-29T03:00:00Z');
  reload = vi.fn(async () => {});
  progress = [];
  ctx = await testContext({ net: web.net, now: () => new Date(time) });
  ctx.games = ctx.games.map((game) => ({
    ...game,
    imageUrl: (ref, width) => `https://pictures.example.org/${width}/${ref}`,
  }));
  ctx.recogniser = {
    ...ctx.recogniser,
    reload,
    fingerprint: async (file) => {
      const text = readFileSync(file, 'utf8');
      if (text === 'damaged') throw badRequest('Das Foto lässt sich nicht öffnen.');
      return vector(text);
    },
  };
  for (const image of NEWEST_FIRST) web.pages.set(address(image), `picture ${image}`);
  writeGallery(ctx.paths.models, { date: '2026-12-29', model: 'test' }, [{ image: 'other', vector: vector('x') }]);
});
afterEach(async () => {
  await web.close();
  ctx.close();
});

const run = (options: { perRun?: number; signal?: AbortSignal; pauseMs?: number } = {}) => {
  const { signal = new AbortController().signal, ...rest } = options;
  return readNewPictures(ctx, (_part, message) => void progress.push(message), signal, { pauseMs: 0, ...rest });
};
const known = () => NEWEST_FIRST.filter((image) => knownImages(ctx.paths.models).has(image));
const asked = () => web.asked.splice(0).map((url) => url.slice(address('').length));

test('pictures without a fingerprint are read, newest sets first, and the recognition gets them at once', async () => {
  expect(await run()).toBe('Neue Kartenbilder: 9 eingelesen.');
  expect(asked()).toEqual(NEWEST_FIRST);
  expect(known()).toEqual(NEWEST_FIRST);
  const gallery = loadGallery(ctx.paths.models);
  expect(gallery.vectors[gallery.rowOf('aa12')! * DIM]).toBe('2'.charCodeAt(0) + 128);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(progress).toContain('3 von 9 Bildern eingelesen');
  expect([readdirSync(ctx.paths.images), readdirSync(ctx.paths.downloads)]).toEqual([[], []]);
  expect(await run()).toBe('Alle Kartenbilder sind bekannt.');
  expect(asked()).toEqual([]);
  expect(reload).toHaveBeenCalledTimes(1);
});

test('one run takes a limited number, and pictures of variants come after cards that are not known at all', async () => {
  const catalog = openCatalogDb(ctx.paths.catalogDb);
  catalog.exec(`UPDATE variant SET image = 'vv1' WHERE print_id = (SELECT id FROM print WHERE image = '715168')`);
  catalog.close();
  web.pages.set(address('vv1'), 'picture vv1');
  const began = performance.now();
  expect(await run({ perRun: 4, pauseMs: 50 })).toBe('Neue Kartenbilder: 4 eingelesen, 6 für die nächsten Tage übrig.');
  // With a pause after every picture.
  expect(performance.now() - began).toBeGreaterThan(190);
  expect(asked()).toEqual(NEWEST_FIRST.slice(0, 4));
  await run({ perRun: 4 });
  expect(asked()).toEqual(NEWEST_FIRST.slice(4, 8));
  await run({ perRun: 4 });
  expect(asked()).toEqual(['bb12', 'vv1']);
});

test('pictures of sealed products are never read, or the recognition would mistake a card for a box', async () => {
  await run();
  const products = ctx.db.prepare(
    'SELECT DISTINCT image FROM cat.print WHERE product IS NOT NULL AND image IS NOT NULL',
  );
  const images = products.pluck().all() as string[];
  expect(images.toSorted()).toEqual(['655001', '714495']);
  expect(asked().filter((image) => images.includes(image))).toEqual([]);
});

test('a picture that cannot be read stops nobody and is tried again on some later days, but not for ever', async () => {
  web.pages.set(address('715168'), 'damaged');
  web.pages.delete(address('aa01'));
  expect(await run()).toBe('Neue Kartenbilder: 7 eingelesen, 2 nicht lesbar.');
  expect(known()).toHaveLength(7);
  asked();
  await run();
  expect(asked()).toEqual([]);
  web.pages.set(address('aa01'), 'picture aa01');
  const start = time;
  const tried: Record<number, string[]> = {};
  for (const day of [1, 2, 3, 6, 7, 14, 15, 30, 31, 62, 63, 126, 127, 1000]) {
    time = start + day * DAY;
    await run();
    const images = asked();
    if (images.length > 0) tried[day] = images;
  }
  const damaged = ['715168'];
  expect(tried).toEqual({
    1: ['715168', 'aa01'],
    3: damaged,
    7: damaged,
    15: damaged,
    31: damaged,
    63: damaged,
    127: damaged,
  });
  expect(known()).toHaveLength(8);
});

test('a picture that failed while the clock was ahead does not wait for that day', async () => {
  web.pages.delete(address('aa01'));
  const start = time;
  time = start + 60 * DAY;
  await run();
  web.pages.set(address('aa01'), 'picture aa01');
  asked();
  time = start + DAY;
  await run();
  expect(asked()).toEqual(['aa01']);
});

test('pictures of a whole set that are not there yet do not stop the others', async () => {
  // TCGplayer answers like this for a picture that does not exist.
  const refuse: RequestListener = (_request, response) => void response.writeHead(403).end();
  for (const image of NEWEST_FIRST.slice(0, 5)) web.pages.set(address(image), refuse);
  expect(await run()).toBe('Neue Kartenbilder: 4 eingelesen, 5 nicht lesbar.');
  expect(known()).toEqual(NEWEST_FIRST.slice(5));
});

test('pictures that break off several times in a row end the job with a German message', async () => {
  for (const image of NEWEST_FIRST)
    web.pages.set(address(image), (_request, response) => {
      response.writeHead(200, { 'content-length': 1000 }).write('half');
      setTimeout(() => response.destroy(), 20);
    });
  await expect(run()).rejects.toThrow(/nicht vollständig geliefert/);
  expect(asked()).toHaveLength(3);
});

test('a source that does not answer ends the job, and what was read before is kept', async () => {
  for (const image of NEWEST_FIRST.slice(3))
    web.pages.set(address(image), (_request, response) => void response.writeHead(503).end());
  await expect(run()).rejects.toThrow(/antwortet mit Fehler 503/);
  expect(known()).toEqual(NEWEST_FIRST.slice(0, 3));
  expect(new Set(asked()).size).toBe(6);
  expect(reload).toHaveBeenCalledTimes(1);
  // The next attempt does not hang on the same pictures.
  for (const image of NEWEST_FIRST) web.pages.set(address(image), `picture ${image}`);
  await run();
  expect(known()).toHaveLength(6);
});

test('a recognition that does not start ends the job at once', async () => {
  ctx.recogniser.fingerprint = async () => {
    throw new HttpError(503, 'recognition-unavailable', 'Die Kartenerkennung konnte nicht starten.');
  };
  await expect(run()).rejects.toThrow('Die Kartenerkennung konnte nicht starten.');
  expect(asked()).toHaveLength(1);
  expect(reload).not.toHaveBeenCalled();
});

test('a stop is obeyed at once, even while the recognition is busy, and keeps what was read', async () => {
  const stop = new AbortController();
  let calls = 0;
  ctx.recogniser.fingerprint = async () => {
    if (++calls < 3) return vector('x');
    setTimeout(() => stop.abort(new Error('stopped')), 50);
    return new Promise(() => {});
  };
  const began = performance.now();
  await expect(run({ signal: stop.signal })).rejects.toThrow('stopped');
  expect(performance.now() - began).toBeLessThan(1500);
  expect(known()).toEqual(NEWEST_FIRST.slice(0, 2));
});

test('nothing is done without the models', async () => {
  ctx.recogniser.state = () => ({ state: 'missing', progress: null, message: null });
  expect(await run()).toMatch(/noch nicht geladen/);
  expect(asked()).toEqual([]);
});
