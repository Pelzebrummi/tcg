import { expect, test } from 'vitest';
import type { Box } from './text-boxes.ts';
import { cutLine, decode, LINE_HEIGHT } from './text-line.ts';

/** A white picture with a tilted bar whose left end is red and whose right end is blue. */
const picture = (degrees: number) => {
  const width = 400;
  const height = 400;
  const data = Buffer.alloc(width * height * 3, 255);
  const c = Math.cos((degrees * Math.PI) / 180);
  const s = Math.sin((degrees * Math.PI) / 180);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const along = (x - 200) * c + (y - 200) * s;
      const across = (y - 200) * c - (x - 200) * s;
      if (Math.abs(along) <= 100 && Math.abs(across) <= 12) {
        data.set(along < 0 ? [255, 0, 0] : [0, 0, 255], (y * width + x) * 3);
      }
    }
  const corner = (a: number, b: number) => [200 + a * c - b * s, 200 + a * s + b * c] as const;
  const box: Box = [corner(-100, -12), corner(100, -12), corner(100, 12), corner(-100, 12)];
  return { photo: { data, width, height }, box };
};
/** Blue, green, red at a place of the cut line, as 0 or 1. */
const colour = (line: { values: Float32Array; width: number }, x: number, y: number) =>
  [0, 1, 2].map((channel) => (line.values[(channel * LINE_HEIGHT + y) * line.width + x]! > 0 ? 1 : 0));

test('straightens a tilted line to the height the reader expects', () => {
  for (const degrees of [0, 17, -30]) {
    const { photo, box } = picture(degrees);
    const line = cutLine(photo, box);
    expect(line.width).toBeGreaterThanOrEqual(320);
    // 200 x 24 pixels become 400 x 48; the ends keep their colours, so nothing is mirrored.
    expect(Math.abs(line.width - 400)).toBeLessThan(6);
    expect(colour(line, 40, 24)).toEqual([0, 0, 1]);
    expect(colour(line, 360, 24)).toEqual([1, 0, 0]);
  }
});

test('lays an upright line on its side and fills a short one up', () => {
  const { photo } = picture(90);
  // Corners as the finder gives them for a bar that stands upright, red end on top.
  const standing: Box = [
    [188, 100],
    [212, 100],
    [212, 300],
    [188, 300],
  ];
  const line = cutLine(photo, standing);
  expect(Math.abs(line.width - 400)).toBeLessThan(6);
  expect(colour(line, 40, 24)).toEqual([0, 0, 1]);
  expect(colour(line, 360, 24)).toEqual([1, 0, 0]);

  const short = cutLine(photo, [
    [190, 150],
    [210, 150],
    [210, 170],
    [190, 170],
  ]);
  expect(short.width).toBe(320);
  expect(short.values[24 * 320 + 300]).toBe(0);
});

test('a box outside the picture repeats its edge instead of failing', () => {
  const { photo } = picture(0);
  const line = cutLine(photo, [
    [-50, -20],
    [30, -20],
    [30, 10],
    [-50, 10],
  ]);
  expect(line.values.every(Number.isFinite)).toBe(true);
  expect(colour(line, 5, 5)).toEqual([1, 1, 1]);
});

test('reads the best character per step, once per run, blanks separate repeats', () => {
  const characters = ['', '0', '1', '/', ' '];
  const steps = [1, 1, 0, 1, 2, 2, 3, 0, 4];
  const scores = new Float32Array(steps.length * characters.length).fill(0.01);
  steps.forEach((best, step) => {
    scores[step * characters.length + best] = step === 4 ? 0.5 : 0.9;
  });
  const { text, confidence } = decode(scores, characters);
  expect(text).toBe('001/ ');
  expect(confidence).toBeCloseTo((0.9 * 4 + 0.5) / 5);
  expect(decode(new Float32Array(10), characters)).toEqual({ text: '', confidence: 0 });
});
