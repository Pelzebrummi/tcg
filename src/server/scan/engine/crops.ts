import type { Region } from 'sharp';
import type { ScanConfig } from '#games/types.ts';

/** Part of a photo in pixels, not rounded. */
export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Width of a card divided by its height, 63 x 88 mm. */
const SHAPE = 0.716;
const SIZES = [1, 0.85, 0.7, 0.58, 0.48];

/** Upright crops around the middle of the photo. One of them fits, so the card need not be found first. */
export const crops = (width: number, height: number): Crop[] => {
  const largest = Math.min(width, height * SHAPE);
  return SIZES.map((size) => {
    const w = largest * size;
    const h = w / SHAPE;
    return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
  });
};

const between = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

/** The matcher sees a card scaled to 224 x 312 and of that the 224 rows in the middle. */
export const squareOf = (card: Crop, width: number, height: number): Region => {
  const left = between(Math.round(card.x), 0, width - 1);
  const top = between(Math.round(card.y + (card.height * 44) / 312), 0, height - 1);
  return {
    left,
    top,
    width: between(Math.round(card.width), 1, width - left),
    height: between(Math.round((card.height * 224) / 312), 1, height - top),
  };
};

/** Where the number of the card in this crop is printed, or null when that lies outside the photo. */
export const numberArea = (
  card: Crop,
  region: Pick<ScanConfig['region'], 'x0' | 'x1' | 'y0' | 'y1'>,
  width: number,
  height: number,
): Region | null => {
  const left = Math.max(0, Math.trunc(card.x + region.x0 * card.width));
  const top = Math.max(0, Math.trunc(card.y + region.y0 * card.height));
  const right = Math.min(width, Math.trunc(card.x + region.x1 * card.width));
  const bottom = Math.min(height, Math.trunc(card.y + region.y1 * card.height));
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
};
