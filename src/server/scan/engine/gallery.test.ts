import { appendFileSync, mkdtempSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { DIM, quantise } from './fingerprint.ts';
import { appendExtra, knownImages, loadGallery, writeGallery } from './gallery.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-gallery-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A fingerprint that points mainly in one direction. */
const vector = (direction: number): Int8Array =>
  quantise(Float32Array.from({ length: DIM }, (_, i) => (i === direction ? 1 : 0.001 * (i % 7))));

const write = (images: string[], model = 'm1', date = '2026-12-29') =>
  writeGallery(
    dir,
    { date, model },
    images.map((image, i) => ({ image, vector: vector(i) })),
  );

test('gives back pictures and fingerprints of both files, found by name', () => {
  write(['c', 'a', 'b']);
  appendExtra(dir, [{ image: '715054', vector: vector(9) }]);
  appendExtra(dir, [{ image: 'ü/ß', vector: vector(10) }]);

  const gallery = loadGallery(dir);
  expect(gallery.count).toBe(5);
  expect(gallery.date).toBe('2026-12-29');
  for (const image of ['a', 'b', 'c', '715054', 'ü/ß']) expect(gallery.image(gallery.rowOf(image)!)).toBe(image);
  expect(gallery.rowOf('d')).toBeNull();
  const stored = gallery.vectors.subarray(gallery.rowOf('c')! * DIM, (gallery.rowOf('c')! + 1) * DIM);
  expect([...stored].map((value) => value - 128)).toEqual([...vector(0)]);
  expect(knownImages(dir)).toEqual(new Set(['a', 'b', 'c', '715054', 'ü/ß']));
});

test('an interrupted append loses only the picture that was being written', () => {
  write(['a']);
  appendExtra(dir, [
    { image: 'x', vector: vector(1) },
    { image: 'y', vector: vector(2) },
  ]);
  const file = path.join(dir, 'extra.bin');
  truncateSync(file, statSync(file).size - 100);

  expect(knownImages(dir)).toEqual(new Set(['a', 'x']));
  appendExtra(dir, [{ image: 'z', vector: vector(3) }]);
  const gallery = loadGallery(dir);
  expect(gallery.count).toBe(3);
  expect(gallery.vectors[gallery.rowOf('z')! * DIM + 3]).toBe(255);
});

test('fingerprints of another model are not mixed in', () => {
  write(['a'], 'm1');
  appendExtra(dir, [{ image: 'x', vector: vector(1) }]);
  write(['a', 'b'], 'm2');

  expect(loadGallery(dir).count).toBe(2);
  expect(knownImages(dir)).toEqual(new Set(['a', 'b']));
  appendExtra(dir, [{ image: 'y', vector: vector(1) }]);
  expect(knownImages(dir)).toEqual(new Set(['a', 'b', 'y']));
});

test('refuses files it cannot trust', () => {
  write(['a', 'b']);
  const file = path.join(dir, 'gallery.bin');
  const whole = readFileSync(file);
  writeFileSync(file, whole.subarray(0, whole.length - 1));
  expect(() => loadGallery(dir)).toThrow(/gallery\.bin/);
  writeFileSync(file, 'something else');
  expect(() => loadGallery(dir)).toThrow(/gallery\.bin/);
  writeFileSync(file, whole);
  appendFileSync(path.join(dir, 'extra.bin'), 'rubbish');
  expect(loadGallery(dir).count).toBe(2);
});

test('a fingerprint keeps its direction', () => {
  const original = Float32Array.from({ length: DIM }, (_, i) => Math.sin(i * 1.7) / 23);
  const stored = quantise(original);
  let dot = 0;
  let a = 0;
  let b = 0;
  for (let i = 0; i < DIM; i++) {
    dot += original[i]! * stored[i]!;
    a += original[i]! ** 2;
    b += stored[i]! ** 2;
  }
  expect(dot / Math.sqrt(a * b)).toBeGreaterThan(0.9999);
  expect(quantise(new Float32Array(DIM)).every((value) => value === 0)).toBe(true);
});
