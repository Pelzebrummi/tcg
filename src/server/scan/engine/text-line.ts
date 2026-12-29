import type { Photo } from './photo.ts';
import type { Box, Point } from './text-boxes.ts';

/** Fixed by the reading model. */
export const LINE_HEIGHT = 48;
const NARROWEST = 320;
const WIDEST = 3200;

/** Input of the reading model: blue, green and red one after the other, from -1 to 1. */
export interface Line {
  values: Float32Array;
  width: number;
}

const distance = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Cuts a box out of the photo so that its text is level, 48 pixels high and reads from left to right. */
export const cutLine = ({ data, width, height }: Photo, box: Box): Line => {
  let [topLeft, topRight, bottomRight, bottomLeft] = box;
  let long = Math.max(distance(topLeft, topRight), distance(bottomRight, bottomLeft));
  let high = Math.max(distance(topLeft, bottomLeft), distance(topRight, bottomRight));
  if (high >= 1.5 * long) {
    [topLeft, topRight, bottomRight, bottomLeft] = [topRight, bottomRight, bottomLeft, topLeft];
    [long, high] = [high, long];
  }
  const columns = Math.min(WIDEST, Math.max(16, Math.ceil((LINE_HEIGHT * long) / Math.max(1, high))));
  const lineWidth = Math.max(NARROWEST, columns);
  const values = new Float32Array(3 * LINE_HEIGHT * lineWidth);
  const plane = LINE_HEIGHT * lineWidth;

  for (let row = 0; row < LINE_HEIGHT; row++) {
    const v = (row + 0.5) / LINE_HEIGHT;
    for (let column = 0; column < columns; column++) {
      const u = (column + 0.5) / columns;
      const at = (axis: 0 | 1): number =>
        (1 - v) * ((1 - u) * topLeft[axis] + u * topRight[axis]) +
        v * ((1 - u) * bottomLeft[axis] + u * bottomRight[axis]);
      const x = Math.min(width - 1, Math.max(0, at(0)));
      const y = Math.min(height - 1, Math.max(0, at(1)));
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      const right = x0 + 1 < width ? 3 : 0;
      const down = y0 + 1 < height ? width * 3 : 0;
      const pixel = (y0 * width + x0) * 3;
      for (let channel = 0; channel < 3; channel++) {
        const p = pixel + 2 - channel;
        const upper = data[p]! * (1 - fx) + data[p + right]! * fx;
        const lower = data[p + down]! * (1 - fx) + data[p + down + right]! * fx;
        values[channel * plane + row * lineWidth + column] = (upper * (1 - fy) + lower * fy) / 127.5 - 1;
      }
    }
  }
  return { values, width: lineWidth };
};

/**
 * Turns the scores of the reading model into text. Per step it names one character or, as class 0, nothing;
 * the same character on neighbouring steps is one character.
 */
export const decode = (scores: Float32Array, characters: readonly string[]): { text: string; confidence: number } => {
  let text = '';
  let sum = 0;
  let count = 0;
  let previous = 0;
  for (let at = 0; at < scores.length; at += characters.length) {
    let best = 0;
    let score = scores[at]!;
    for (let i = 1; i < characters.length; i++) {
      if (scores[at + i]! > score) {
        score = scores[at + i]!;
        best = i;
      }
    }
    if (best !== 0 && best !== previous) {
      text += characters[best];
      sum += score;
      count++;
    }
    previous = best;
  }
  return { text, confidence: count === 0 ? 0 : sum / count };
};
