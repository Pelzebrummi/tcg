import { expect, test } from 'vitest';
import { pointsSince } from './history.ts';

const points = [
  { day: '2026-01-10', value: 100 },
  { day: '2026-02-01', value: 120 },
  { day: '2026-03-01', value: 90 },
];

test('a range starts with the value that applied on its first day', () => {
  expect(pointsSince(points, '2026-02-10')).toEqual([
    { day: '2026-02-10', value: 120 },
    { day: '2026-03-01', value: 90 },
  ]);
  expect(pointsSince(points, '2026-02-01')).toEqual(points.slice(1));
});

test('a price that has not changed for long is a level line, and an early start invents nothing', () => {
  expect(pointsSince(points, '2026-12-01')).toEqual([{ day: '2026-12-01', value: 90 }]);
  expect(pointsSince(points.slice(0, 1), '2026-12-01')).toEqual([{ day: '2026-12-01', value: 100 }]);
  expect(pointsSince(points, '2025-06-01')).toEqual(points);
  expect(pointsSince([], '2026-01-01')).toEqual([]);
});
