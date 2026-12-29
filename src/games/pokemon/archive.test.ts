import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { openArchive } from './archive.ts';
import { zipOf } from './testing.ts';

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-zip-'));
  file = path.join(dir, 'dataset.zip');
});

afterEach(() => {
  // Fails on Windows while something still holds the file open.
  rmSync(dir, { recursive: true });
});

const FILES = {
  'release-1/README.md': 'not json',
  'release-1/v2/index.json': '{"version":"2.1.0"}',
  'release-1/v2/sets/german/eins.json': JSON.stringify({ name: 'Größe', cards: 'x'.repeat(400_000) }),
  'release-1/v2/schema/set.json': '{}',
};

test.each([false, true])('reads files below the version folder, compressed: %s', async (compress) => {
  writeFileSync(file, zipOf(FILES, compress));
  const archive = await openArchive(file, /^index|^sets/);
  expect(archive.names).toEqual(['index.json', 'sets/german/eins.json']);
  expect(await archive.json('index.json')).toEqual({ version: '2.1.0' });
  expect(await archive.json('sets/german/eins.json')).toMatchObject({ name: 'Größe' });
  expect(await archive.json('sets/german/zwei.json')).toBeNull();
  archive.close();
});

test('says in German that the file is damaged, and lets go of it', async () => {
  const whole = zipOf(FILES);
  writeFileSync(file, whole.subarray(0, whole.length / 2));
  await expect(openArchive(file, /./)).rejects.toThrow('Die Kartendaten von CardCorpus sind beschädigt.');
});

test('a damaged entry does not pass as a missing one', async () => {
  const whole = zipOf({ 'release-1/v2/index.json': '{"version":"2.0.0"}' }, true);
  whole.fill(0xff, 60, 70);
  writeFileSync(file, whole);
  const archive = await openArchive(file, /./);
  await expect(archive.json('index.json')).rejects.toThrow('Die Kartendaten von CardCorpus sind beschädigt.');
  archive.close();
});

test('reading many files lets other events through, so that an import can be cancelled', async () => {
  const names = Array.from({ length: 300 }, (_, i) => `release-1/v2/paintings/${i}.json`);
  writeFileSync(file, zipOf(Object.fromEntries(names.map((name) => [name, '{}']))));
  const archive = await openArchive(file, /./);
  let cancelled = false;
  setImmediate(() => {
    cancelled = true;
  });
  let read = 0;
  for (; read < archive.names.length && !cancelled; read++) await archive.json(archive.names[read]!);
  archive.close();
  expect(read).toBeLessThan(200);
});
