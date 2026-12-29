import { expect, test } from 'vitest';
import { rulingFor } from './chart.ts';

test('the ruling has round amounts around all values, and never too many lines', () => {
  expect(rulingFor([98_000, 123_400])).toEqual([90_000, 100_000, 110_000, 120_000, 130_000]);
  for (let low = 0; low < 3_000_000; low = Math.ceil(low * 1.7) + 1)
    for (const more of [1, 12, 250, 4_999, 70_000, 9_000_000]) {
      const ruling = rulingFor([low + more, low, low + Math.floor(more / 2)]);
      expect(ruling.length, `${low} + ${more}`).toBeGreaterThanOrEqual(3);
      expect(ruling.length, `${low} + ${more}`).toBeLessThanOrEqual(6);
      expect(ruling[0]).toBeGreaterThanOrEqual(0);
      expect(ruling[0]).toBeLessThanOrEqual(low);
      expect(ruling.at(-1)).toBeGreaterThanOrEqual(low + more);
      for (const value of ruling) expect(Number.isInteger(value)).toBe(true);
    }
});

test('a change of a few cents looks small for a valuable card', () => {
  const ruling = rulingFor([100_000, 100_050]);
  expect(ruling.at(-1)! - ruling[0]!).toBeGreaterThanOrEqual(6_000);
});
