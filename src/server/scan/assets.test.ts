import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import type { RequestListener } from 'node:http';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type FakeInternet, fakeInternet } from '../jobs/testing.ts';
import { type TestContext, testContext } from '../testing.ts';
import { installRelease } from './assets.ts';
import { createRecogniser } from './client.ts';
import { type Manifest, MODEL_FILES, modelsPresent } from './engine/files.ts';
import { RELEASE } from './release.ts';

const ADDRESS = 'https://example.org/scan-v1/';

let ctx: TestContext;
let web: FakeInternet;
let contents: Map<string, Buffer>;
let progress: { part: number | null; message: string }[];
/** Requests as "name from byte". */
let asked: string[];

beforeEach(async () => {
  web = await fakeInternet();
  ctx = await testContext({ net: web.net });
  contents = new Map(MODEL_FILES.map((name, i) => [name, randomBytes(200_000 + i * 100_000)]));
  progress = [];
  asked = [];
  for (const [name, body] of contents) web.pages.set(ADDRESS + name, serve(name, body));
});
afterEach(async () => {
  await web.close();
  ctx.close();
});

const serve =
  (name: string, body: Buffer): RequestListener =>
  (request, response) => {
    const from = Number(/bytes=(\d+)-/.exec(request.headers.range ?? '')?.[1] ?? 0);
    asked.push(`${name} ${from}`);
    response.writeHead(from ? 206 : 200, { 'content-length': body.length - from }).end(body.subarray(from));
  };
const release = (): Manifest => ({
  format: 1,
  date: '2026-12-29',
  files: [...contents].map(([name, body]) => {
    return { name, size: body.length, sha256: createHash('sha256').update(body).digest('hex') };
  }),
});
const run = (signal = new AbortController().signal, wanted = release()) =>
  installRelease(ctx, ADDRESS, wanted, (part, message) => void progress.push({ part, message }), signal);
const installed = (name: string) => readFileSync(path.join(ctx.paths.models, name)).equals(contents.get(name)!);
const everything = () => MODEL_FILES.map((name) => `${name} 0`);

test('all files appear at once, with progress over the whole, and the next start loads nothing', async () => {
  const last = MODEL_FILES.at(-1)!;
  let before: string[] = [];
  web.pages.set(ADDRESS + last, (request, response) => {
    before = readdirSync(ctx.paths.models);
    serve(last, contents.get(last)!)(request, response);
  });
  expect(await run()).toMatch(/geladen/);
  expect(before).toHaveLength(1);
  expect(MODEL_FILES.every(installed)).toBe(true);
  expect(readdirSync(ctx.paths.models).sort()).toEqual([...MODEL_FILES, 'manifest.json'].sort());
  expect(progress.at(-1)).toEqual({ part: 1, message: '2 von 2 MB geladen' });
  const parts = progress.map(({ part }) => part!);
  expect(parts).toEqual(parts.toSorted((a, b) => a - b));
  asked = [];
  expect(await run()).toMatch(/aktuell/);
  expect(asked).toEqual([]);
});

test('an interrupted download goes on where it stopped', async () => {
  const [first, second] = MODEL_FILES;
  const folder = path.join(ctx.paths.models, 'download');
  const received = () => {
    const part = existsSync(folder) && readdirSync(folder).find((name) => name.endsWith(`${second}.part`));
    return part ? statSync(path.join(folder, part)).size : 0;
  };
  web.pages.set(ADDRESS + second, (_request, response) => {
    const body = contents.get(second)!;
    response.writeHead(200, { 'content-length': body.length }).write(body.subarray(0, 150_000));
  });
  const stop = new AbortController();
  const stopped = expect(run(stop.signal)).rejects.toThrow('stopped');
  await vi.waitFor(() => expect(received()).toBeGreaterThan(0));
  const began = performance.now();
  stop.abort(new Error('stopped'));
  await stopped;
  expect(performance.now() - began).toBeLessThan(2000);
  expect(modelsPresent(ctx.paths.models)).toBe(false);

  const part = received();
  web.pages.set(ADDRESS + second, serve(second, contents.get(second)!));
  asked = [];
  await run();
  expect(asked[0]).toBe(`${second} ${part}`);
  expect(asked.some((request) => request.startsWith(first))).toBe(false);
  expect(MODEL_FILES.every(installed)).toBe(true);
});

test('a file with a wrong checksum is thrown away and fetched once more', async () => {
  const [name] = MODEL_FILES;
  const wrong = serve(name, randomBytes(200_000));
  web.pages.set(ADDRESS + name, (request, response) => {
    const listener = asked.length === 0 ? wrong : serve(name, contents.get(name)!);
    listener(request, response);
  });
  await run();
  expect(asked.slice(0, 2)).toEqual([`${name} 0`, `${name} 0`]);
  expect(installed(name)).toBe(true);
});

test('a file that stays damaged ends the job, and nothing of it is used', async () => {
  const [name] = MODEL_FILES;
  web.pages.set(ADDRESS + name, serve(name, randomBytes(200_000)));
  await expect(run()).rejects.toThrow(/gallery\.bin.*beschädigt/);
  expect(asked).toEqual([`${name} 0`, `${name} 0`]);
  expect(existsSync(path.join(ctx.paths.models, name))).toBe(false);
});

test('an older set works until the new one is complete, and unchanged files are not loaded again', async () => {
  await run();
  const [name] = MODEL_FILES;
  const old = contents.get(name)!;
  contents.set(name, randomBytes(300_000));
  web.pages.set(ADDRESS + name, (_request, response) => void response.writeHead(404).end());
  await expect(run()).rejects.toThrow(/Fehler 404/);
  expect(readFileSync(path.join(ctx.paths.models, name)).equals(old)).toBe(true);
  expect(modelsPresent(ctx.paths.models)).toBe(true);
  web.pages.set(ADDRESS + name, serve(name, contents.get(name)!));
  asked = [];
  await run();
  expect(asked).toEqual([`${name} 0`]);
  expect(MODEL_FILES.every(installed)).toBe(true);
});

test('files that are there without a list are checked, not trusted', async () => {
  const [good, bad] = MODEL_FILES;
  mkdirSync(ctx.paths.models, { recursive: true });
  writeFileSync(path.join(ctx.paths.models, good), contents.get(good)!);
  writeFileSync(path.join(ctx.paths.models, bad), randomBytes(contents.get(bad)!.length));
  await run();
  expect(asked).toEqual(everything().slice(1));
  expect(MODEL_FILES.every(installed)).toBe(true);
});

test('a file damaged later is fetched again after the recognition could not start with it', async () => {
  await run();
  const [name] = MODEL_FILES;
  writeFileSync(path.join(ctx.paths.models, name), randomBytes(contents.get(name)!.length));
  const child = path.join(ctx.paths.models, 'child.mjs');
  writeFileSync(child, "process.send({ type: 'failed', message: 'gallery.bin' }, () => process.exit(1));");
  const recogniser = createRecogniser(ctx.paths, { child });
  await expect(recogniser.fingerprint('photo')).rejects.toThrow('Die Kartenerkennung konnte nicht starten.');
  await recogniser.stop();
  asked = [];
  await run();
  expect(asked).toEqual([`${name} 0`]);
  expect(installed(name)).toBe(true);
});

test('too little space is noticed before anything is loaded', async () => {
  const wanted = release();
  wanted.files[0]!.size = 1e16;
  await expect(run(undefined, wanted)).rejects.toThrow(/Speicherplatz.*10\.000\.000\.\d{3} MB/);
  expect(asked).toEqual([]);
});

test('the published list has everything the recognition needs', () => {
  const names = RELEASE.files.map(({ name }) => name);
  expect(names).toEqual(expect.arrayContaining([...MODEL_FILES, 'licences.txt']));
});
