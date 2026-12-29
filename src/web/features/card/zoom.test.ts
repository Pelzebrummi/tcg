import { describe, expect, test } from 'vitest';
import { grab, MOST, settle, WHOLE } from './zoom.ts';

/** Where a spot of the picture lies on the screen. Both are measured from the middle. */
const place = ({ scale, x, y }: typeof WHOLE, spot: { x: number; y: number }) => ({
  x: x + spot.x * scale,
  y: y + spot.y * scale,
});

describe('two fingers', () => {
  test('keep hold of the spot they were put on', () => {
    const from = { x: 60, y: -40 };
    const once = grab(WHOLE, from, { x: 80, y: -10 }, 2);
    expect(place(once, from)).toEqual({ x: 80, y: -10 });
    // The spot below the fingers is another one once the picture has moved.
    const spot = { x: (30 - once.x) / once.scale, y: (50 - once.y) / once.scale };
    const twice = grab(once, { x: 30, y: 50 }, { x: 0, y: 0 }, 3);
    expect(place(twice, spot).x).toBeCloseTo(0);
    expect(place(twice, spot).y).toBeCloseTo(0);
  });
});

describe('after letting go', () => {
  const picture = { width: 386, height: 539 };
  const room = { width: 402, height: 812 };

  test('a small picture returns to its full size in the middle', () => {
    expect(settle({ scale: 0.6, x: 40, y: 90 }, picture, room)).toEqual(WHOLE);
  });

  test('an enlarged one cannot be pushed off the screen', () => {
    // 772 x 1078: 185 wider and 133 higher than the screen on every side.
    expect(settle({ scale: 2, x: 900, y: -900 }, picture, room)).toEqual({ scale: 2, x: 185, y: -133 });
    expect(settle({ scale: 2, x: -20, y: 10 }, picture, room)).toEqual({ scale: 2, x: -20, y: 10 });
  });

  test('a side that fits stays in the middle', () => {
    expect(settle({ scale: 1.2, x: 60, y: 60 }, picture, room)).toMatchObject({ x: expect.closeTo(30.6), y: 0 });
    expect(settle({ scale: 50, x: 0, y: 0 }, picture, room).scale).toBe(MOST);
  });
});
