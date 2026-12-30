import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { GameModule } from '#games/types.ts';
import { createNet, type Net } from '../net.ts';
import { type TestContext, testContext, testServer } from '../testing.ts';
import { getImage, pruneImages } from './cache.ts';
import { registerImages } from './routes.ts';
import { imageType } from './type.ts';

const box = (brands: string) =>
  Buffer.concat([Buffer.from([0, 0, 0, 8 + brands.length]), Buffer.from(`ftyp${brands}`)]);
const AVIF = Buffer.concat([box('avif\0\0\0\0avifmif1'), Buffer.alloc(200, 1)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 2)]);

let ctx: TestContext;
let source: Server;
let handle: RequestListener;
let asked: string[];

beforeEach(async () => {
  asked = [];
  handle = (_request, response) => response.end(AVIF);
  source = createServer((request, response) => {
    asked.push(request.url!);
    handle(request, response);
  });
  await new Promise<void>((done) => source.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(source.address() as AddressInfo).port}`;
  ctx = await testContext({ net: createNet('1.0.0', [1]) });
  ctx.games = ctx.games.map(
    (game): GameModule => ({ ...game, imageUrl: (ref, width) => (ref === 'none' ? null : `${base}/${width}/${ref}`) }),
  );
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  source.closeAllConnections();
  await new Promise((done) => source.close(done));
  ctx.close();
});

const get = async (url: string) => {
  const app = testServer(ctx, [registerImages]);
  const answer = await app.inject(url);
  await app.close();
  return answer;
};
const stored = () =>
  readdirSync(ctx.paths.images, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();

describe('a picture', () => {
  test('is fetched once and then comes from the disk with the right type', async () => {
    const first = await get('/api/img/pokemon/480/aa01');
    expect(first.statusCode).toBe(200);
    expect(first.headers['content-type']).toBe('image/avif');
    expect(first.headers['cache-control']).toBe('private, max-age=31536000, immutable');
    expect(first.rawPayload.equals(AVIF)).toBe(true);
    source.closeAllConnections();
    handle = (_request, response) => response.writeHead(500).end();
    const second = await get('/api/img/pokemon/480/aa01');
    expect(second.rawPayload.equals(AVIF)).toBe(true);
    expect(asked).toEqual(['/480/aa01']);
  });
  test('is stored per game and width', async () => {
    await get('/api/img/pokemon/240/aa01');
    handle = (_request, response) => response.end(JPEG);
    expect((await get('/api/img/pokemon/960/aa01')).headers['content-type']).toBe('image/jpeg');
    expect((await get('/api/img/cyberpunk/240/aa01')).headers['content-type']).toBe('image/jpeg');
    expect((await get('/api/img/pokemon/240/aa01')).headers['content-type']).toBe('image/avif');
    expect(asked).toHaveLength(3);
  });
  test('is downloaded once for many simultaneous requests', async () => {
    handle = (_request, response) => void setTimeout(() => response.end(AVIF), 50);
    const images = await Promise.all(Array.from({ length: 20 }, () => getImage(ctx, 'pokemon', 240, 'aa01')));
    expect(new Set(images.map((image) => image.file)).size).toBe(1);
    expect(asked).toHaveLength(1);
    expect(stored()).toEqual(['aa01']);
  });
});

test('downloads at most six pictures at a time, also after failures', async () => {
  let open = 0;
  let most = 0;
  handle = (request, response) => {
    most = Math.max(most, ++open);
    setTimeout(() => {
      open--;
      if (request.url!.endsWith('5')) response.end('broken');
      else response.end(AVIF);
    }, 20);
  };
  const results = await Promise.allSettled(
    Array.from({ length: 30 }, (_, i) => getImage(ctx, 'pokemon', 240, `card-${i}`)),
  );
  expect(most).toBe(6);
  expect(results.filter((result) => result.status === 'rejected')).toHaveLength(3);
  expect(asked).toHaveLength(30);
});

describe('refuses', () => {
  test('references that could leave the folder', async () => {
    writeFileSync(path.join(ctx.paths.images, '..', 'secret'), JPEG);
    for (const ref of [
      '..%2f..%2fsecret',
      '%2e%2e%2fsecret',
      '..%5csecret',
      'a.b',
      'a%00b',
      '%C3%A4',
      'a%20b',
      'a%0a',
    ]) {
      const answer = await get(`/api/img/pokemon/240/${ref}`);
      expect(answer.statusCode, ref).toBe(400);
      expect(answer.json().message, ref).toBe('Ungültiger Bildname.');
    }
    for (const ref of ['', '../secret', 'a/b', '.', 'a\n'])
      await expect(getImage(ctx, 'pokemon', 240, ref), ref).rejects.toMatchObject({ status: 400 });
    expect(asked).toEqual([]);
  });
  test('unknown widths and games', async () => {
    expect((await get('/api/img/pokemon/241/aa01')).statusCode).toBe(400);
    expect((await get('/api/img/chess/240/aa01')).statusCode).toBe(404);
    expect((await get('/api/img/..%2f/240/aa01')).statusCode).toBe(404);
    expect(asked).toEqual([]);
  });
  test('files that are no pictures, and stores nothing', async () => {
    for (const body of ['<html>Fehler</html>', '<svg xmlns="http://www.w3.org/2000/svg"/>', '']) {
      handle = (_request, response) => response.end(body);
      const answer = await get('/api/img/pokemon/240/aa01');
      expect(answer.statusCode).toBe(502);
      expect(answer.headers['cache-control']).toBeUndefined();
      expect(answer.json()).toEqual({ code: 'image-unavailable', message: 'Das Bild konnte nicht geladen werden.' });
    }
    expect(stored()).toEqual([]);
    handle = (_request, response) => response.end(AVIF);
    expect((await get('/api/img/pokemon/240/aa01')).statusCode).toBe(200);
  });
  test('answers that are far too large', async () => {
    handle = (_request, response) => response.end(Buffer.concat([JPEG, Buffer.alloc(11 * 1024 * 1024)]));
    expect((await get('/api/img/pokemon/240/aa01')).statusCode).toBe(502);
    expect(stored()).toEqual([]);
  });
});

test('a download that breaks off leaves nothing behind and works the next time', async () => {
  handle = (_request, response) => {
    response.writeHead(200, { 'content-length': AVIF.length });
    response.write(AVIF.subarray(0, 50), () => setTimeout(() => response.destroy(), 10));
  };
  expect((await get('/api/img/pokemon/240/aa01')).statusCode).toBe(502);
  expect(stored()).toEqual([]);
  handle = (_request, response) => response.end(AVIF);
  expect((await get('/api/img/pokemon/240/aa01')).statusCode).toBe(200);
});

test('a damaged file in the cache is fetched again', async () => {
  const { file } = await getImage(ctx, 'pokemon', 240, 'aa01');
  writeFileSync(file, '');
  await getImage(ctx, 'pokemon', 240, 'aa01');
  expect(readFileSync(file).equals(AVIF)).toBe(true);
  expect(asked).toHaveLength(2);
});

test.each([403, 404])('remembers for an hour that the source has no picture, answer %i', async (status) => {
  handle = (_request, response) => response.writeHead(status).end();
  for (let i = 0; i < 3; i++) {
    const answer = await get('/api/img/pokemon/240/aa01');
    expect(answer.statusCode).toBe(404);
    expect(answer.json()).toEqual({ code: 'not-found', message: 'Kein Bild vorhanden.' });
  }
  expect(asked).toHaveLength(1);
  const [marker] = readdirSync(path.join(ctx.paths.images, 'pokemon', '240', 'aa'));
  const noted = (time: number) =>
    utimesSync(path.join(ctx.paths.images, 'pokemon', '240', 'aa', marker!), new Date(time), new Date(time));
  noted(Date.now() - 61 * 60_000);
  await get('/api/img/pokemon/240/aa01');
  expect(asked).toHaveLength(2);
  // The clock of the server was ahead for a while.
  noted(Date.now() + 60 * 24 * 3_600_000);
  handle = (_request, response) => response.end(AVIF);
  expect((await get('/api/img/pokemon/240/aa01')).statusCode).toBe(200);
  expect(asked).toHaveLength(3);
});

test('asks again soon after a temporary failure', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
  handle = (_request, response) => response.writeHead(503).end();
  expect((await get('/api/img/pokemon/240/aa01')).statusCode).toBe(502);
  expect(warned.mock.calls).toEqual([[expect.stringMatching(/Kartenbild.*\/240\/aa01.*503/)]]);
  handle = (_request, response) => response.end(AVIF);
  expect((await get('/api/img/pokemon/240/aa01')).statusCode).toBe(200);
});

test('waits only once for a source that does not answer, so that the browser has connections left', async () => {
  const { file } = await getImage(ctx, 'pokemon', 240, 'known');
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  // Some get no answer at all, some only the beginning.
  handle = (request, response) => void (request.url!.endsWith('1') && response.write(AVIF.subarray(0, 50)));
  const refused: unknown[] = [];
  for (let i = 0; i < 8; i++) getImage(ctx, 'pokemon', 240, `card-${i}`).catch((error) => refused.push(error.status));
  // Six are asked for, two wait for their turn.
  await vi.waitFor(() => expect(asked).toHaveLength(7));
  await vi.advanceTimersByTimeAsync(5000);
  await vi.waitFor(() => expect(refused).toEqual(Array(8).fill(502)));
  await expect(getImage(ctx, 'pokemon', 480, 'card-0')).rejects.toMatchObject({ status: 502 });
  expect(asked).toHaveLength(7);
  expect(warned.mock.calls).toEqual([[expect.stringMatching(/127\.0\.0\.1:\d+ antwortet nicht/)]]);
  expect((await getImage(ctx, 'pokemon', 240, 'known')).file).toBe(file);
  expect(stored()).toEqual(['known']);

  await vi.advanceTimersByTimeAsync(60_000);
  handle = (_request, response) => response.end(AVIF);
  expect((await getImage(ctx, 'pokemon', 240, 'card-0')).type).toBe('image/avif');
});

test('an address without a host is named, so that whoever adds a game sees the mistake', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
  ctx.games = ctx.games.map((game): GameModule => ({ ...game, imageUrl: (ref) => `file:///app/pictures/${ref}.webp` }));
  await expect(getImage(ctx, 'pokemon', 240, 'aa01')).rejects.toMatchObject({ status: 502 });
  expect(warned.mock.calls).toEqual([[expect.stringMatching(/file:\/\/\/app\/pictures\/aa01\.webp antwortet nicht/)]]);
});

test('a slow line is no reason to give up as long as something arrives', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const slowly = async function* (signal?: AbortSignal) {
    for (let at = 0; at < AVIF.length; at += 100) {
      await new Promise((done) => setTimeout(done, 4000));
      signal?.throwIfAborted();
      yield AVIF.subarray(at, at + 100);
    }
  };
  const get = vi.fn<Net['get']>(async (_url, options) => new Response(slowly(options?.signal)));
  const image = getImage({ ...ctx, net: { ...ctx.net, get } }, 'pokemon', 240, 'aa01');
  await vi.waitFor(() => expect(get).toHaveBeenCalled());
  await vi.advanceTimersByTimeAsync(12_000);
  expect((await image).type).toBe('image/avif');
});

test('says so when the module knows no address', async () => {
  expect((await get('/api/img/pokemon/240/none')).statusCode).toBe(404);
  expect(asked).toEqual([]);
});

test('notes the use of a picture at most once a day', async () => {
  const { file } = await getImage(ctx, 'pokemon', 240, 'aa01');
  const set = (hours: number) => {
    const time = new Date(Date.now() - hours * 3_600_000);
    utimesSync(file, time, time);
    return statSync(file).mtimeMs;
  };
  const recent = set(5);
  await getImage(ctx, 'pokemon', 240, 'aa01');
  expect(statSync(file).mtimeMs).toBe(recent);
  set(30);
  await getImage(ctx, 'pokemon', 240, 'aa01');
  await sleep(10);
  expect(Date.now() - statSync(file).mtimeMs).toBeLessThan(60_000);
});

describe('pruneImages', () => {
  const fill = (name: string, size: number, daysAgo: number) => {
    const file = path.join(ctx.paths.images, 'pokemon', '240', name.slice(0, 2), name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, Buffer.alloc(size));
    const time = new Date(Date.now() - daysAgo * 86_400_000);
    utimesSync(file, time, time);
  };
  test('removes what was not used for the longest time until there is room again', async () => {
    for (let i = 0; i < 100; i++) fill(`${String(i).padStart(2, '0')}x`, 100, i);
    await pruneImages(ctx.paths.images, 10_000);
    expect(stored()).toHaveLength(100);
    fill('new', 100, 0);
    await pruneImages(ctx.paths.images, 10_000);
    expect(stored()).toHaveLength(90);
    expect(stored()).toContain('new');
    expect(stored()).toContain('88x');
    expect(stored()).not.toContain('89x');
  });
  test('copes with a missing folder', async () => {
    await expect(pruneImages(path.join(ctx.paths.images, 'nothing'), 1)).resolves.toBeUndefined();
    expect(existsSync(ctx.paths.images)).toBe(true);
  });
});

test('recognises pictures by their first bytes', () => {
  expect(imageType(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'))).toBe('image/png');
  expect(imageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
  expect(imageType(box('mif1\0\0\0\0miafavif'))).toBe('image/avif');
  expect(imageType(box('heic\0\0\0\0mif1heic'))).toBeNull();
  expect(imageType(Buffer.from('RIFF\0\0\0\0WAVEfmt '))).toBeNull();
  expect(imageType(Buffer.alloc(0))).toBeNull();
});
