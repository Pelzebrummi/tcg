import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buffer } from 'node:stream/consumers';
import { promisify } from 'node:util';
import { expect, onTestFinished, test } from 'vitest';
import yauzl, { type Entry, type Options, type ZipFile } from 'yauzl';
import { zip } from './zip.ts';

const open = promisify<string, Options, ZipFile>(yauzl.open);

/** With another program than the one that has written it. The checksums are checked as well. */
const contentOf = async (file: string): Promise<Record<string, string>> => {
  const archive = await open(file, { lazyEntries: true, autoClose: true });
  const read = promisify<Entry, NodeJS.ReadableStream>(archive.openReadStream.bind(archive));
  const found: Record<string, string> = {};
  return new Promise((resolve, reject) => {
    archive.on('entry', async (entry: Entry) => {
      found[entry.fileName] = String(await buffer(await read(entry)));
      archive.readEntry();
    });
    archive.on('end', () => resolve(found));
    archive.on('error', reject);
    archive.readEntry();
  });
};

test('packs a folder so that others can read it, and the same folder always the same way', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-zip-'));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  const files: Record<string, string> = {
    'a.txt': 'eins',
    'leer.txt': '',
    'tief/drin/Übersicht.json': 'ä'.repeat(50_000),
  };
  for (let i = 0; i < 150; i++) files[`viele/${i}.txt`] = `Nummer ${i}`;
  const source = path.join(dir, 'source');
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(source, name)), { recursive: true });
    writeFileSync(path.join(source, name), text);
  }
  const [first, second] = [path.join(dir, '1.zip'), path.join(dir, '2.zip')];
  await zip(source, first);
  await zip(source, second);
  expect(await contentOf(first)).toEqual(files);
  expect(readFileSync(first).equals(readFileSync(second))).toBe(true);
  expect(readFileSync(first).length).toBeLessThan(40_000);
});
