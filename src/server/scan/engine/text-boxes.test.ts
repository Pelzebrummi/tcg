import { expect, test } from 'vitest';
import { findBoxes, type Point } from './text-boxes.ts';

/** A map of text probability with tilted bars, as the finder returns it. */
const map = (
  width: number,
  height: number,
  bars: { x: number; y: number; length: number; thickness: number; degrees: number; value?: number }[],
) => {
  const values = new Float32Array(width * height).fill(0.02);
  for (const { x, y, length, thickness, degrees, value = 0.9 } of bars) {
    const c = Math.cos((degrees * Math.PI) / 180);
    const s = Math.sin((degrees * Math.PI) / 180);
    for (let py = 0; py < height; py++)
      for (let px = 0; px < width; px++) {
        const along = (px - x) * c + (py - y) * s;
        const across = (py - y) * c - (px - x) * s;
        if (Math.abs(along) <= length / 2 && Math.abs(across) <= thickness / 2) values[py * width + px] = value;
      }
  }
  return { values, width, height };
};
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('finds level and tilted lines with their size, corners clockwise from the top left', () => {
  const boxes = findBoxes(
    map(320, 256, [
      { x: 100, y: 40, length: 120, thickness: 12, degrees: 0 },
      { x: 200, y: 160, length: 100, thickness: 14, degrees: 20 },
    ]),
  );
  expect(boxes).toHaveLength(2);
  const [level, tilted] = boxes.toSorted((a, b) => a[0][1] - b[0][1]);
  // The network marks the core of a line only; the box grows by area x 1.4 / circumference on every side.
  const grown = (length: number, thickness: number) => (length * thickness * 1.4) / (2 * (length + thickness));
  const more = grown(120, 12);
  expect(distance(level![0], [40 - more, 34 - more])).toBeLessThan(1.5);
  expect(distance(level![1], [160 + more, 34 - more])).toBeLessThan(1.5);
  expect(distance(level![2], [160 + more, 46 + more])).toBeLessThan(1.5);
  expect(distance(level![3], [40 - more, 46 + more])).toBeLessThan(1.5);

  expect(distance(tilted![0], tilted![1])).toBeCloseTo(100 + 2 * grown(100, 14), -0.5);
  expect(distance(tilted![0], tilted![3])).toBeCloseTo(14 + 2 * grown(100, 14), -0.5);
  const angle = (Math.atan2(tilted![1][1] - tilted![0][1], tilted![1][0] - tilted![0][0]) * 180) / Math.PI;
  expect(angle).toBeCloseTo(20, -0.5);
});

test('ignores faint areas, specks and an empty map', () => {
  expect(
    findBoxes(
      map(160, 96, [
        { x: 60, y: 30, length: 80, thickness: 10, degrees: 0, value: 0.3 },
        { x: 100, y: 70, length: 2, thickness: 2, degrees: 0 },
      ]),
    ),
  ).toEqual([]);
  expect(findBoxes(map(32, 32, []))).toEqual([]);
});

test('a map that is all text is one box, not a crash', () => {
  const boxes = findBoxes(map(64, 32, [{ x: 32, y: 16, length: 200, thickness: 200, degrees: 0 }]));
  expect(boxes).toHaveLength(1);
});
