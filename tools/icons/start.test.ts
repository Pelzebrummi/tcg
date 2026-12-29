import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { expect, test } from 'vitest';

const page = readFileSync('src/web/index.html', 'utf8');
const LINK =
  /<link rel="apple-touch-startup-image" href="([^"]+)" media="\(device-width: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\)" \/>/g;

test('every iPhone gets a start picture that fills its screen to the pixel', async () => {
  const links = [...page.matchAll(LINK)].map(([, href, width, ratio]) => ({ href: href!, pixels: +width! * +ratio! }));
  expect(links.length).toBe(page.split('apple-touch-startup-image').length - 1);
  expect(links.length).toBeGreaterThan(8);
  expect(new Set(links.map(({ href }) => href)).size).toBe(links.length);
  for (const { href, pixels } of links) {
    const { width, height, size } = await sharp(readFileSync(`src/web/public${href}`)).metadata();
    expect(width, href).toBe(pixels);
    expect(height! / width!, href).toBeGreaterThan(1.4);
    expect(size, href).toBeLessThan(40_000);
  }
});
