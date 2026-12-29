import { expect, test } from 'vitest';
import { crops, numberArea, squareOf } from './crops.ts';

test('five crops with the shape of a card around the middle', () => {
  for (const [width, height] of [
    [1800, 2400],
    [2400, 1800],
    [2400, 300],
    [720, 1280],
  ] as const) {
    const all = crops(width, height);
    expect(all).toHaveLength(5);
    for (const crop of all) {
      expect(crop.width / crop.height).toBeCloseTo(63 / 88, 2);
      expect(crop.x + crop.width / 2).toBeCloseTo(width / 2);
      expect(crop.y + crop.height / 2).toBeCloseTo(height / 2);
      expect(crop.x).toBeGreaterThanOrEqual(-1e-6);
      expect(crop.y).toBeGreaterThanOrEqual(-1e-6);
    }
    expect(all[0]!.width === width || Math.abs(all[0]!.height - height) < 1e-6).toBe(true);
    expect(all[4]!.width).toBeCloseTo(all[0]!.width * 0.48);
  }
});

test('the model sees the middle of the card, and never less than one pixel', () => {
  const square = squareOf({ x: 100, y: 200, width: 716, height: 1000 }, 2000, 2000);
  expect(square).toEqual({ left: 100, top: 341, width: 716, height: 718 });
  expect(squareOf({ x: 0, y: 0, width: 0.3, height: 0.4 }, 1, 1)).toEqual({ left: 0, top: 0, width: 1, height: 1 });
});

test('the area with the number stays inside the photo', () => {
  const area = { x0: -0.12, x1: 1.12, y0: 0.45, y1: 1.12 };
  const card = { x: 100, y: 100, width: 716, height: 1000 };
  expect(numberArea(card, area, 2000, 2000)).toEqual({ left: 14, top: 550, width: 887, height: 670 });
  expect(numberArea(card, area, 820, 1100)).toEqual({ left: 14, top: 550, width: 806, height: 550 });
  // A region of a new game that lies completely outside has nothing to read.
  expect(numberArea(card, { x0: 0, x1: 1, y0: 1.2, y1: 1.4 }, 820, 1100)).toBeNull();
});
