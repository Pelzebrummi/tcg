import { expect, test } from 'vitest';
import { productLinks, tcgplayerImage } from './tcgplayer.ts';

test('names the picture that fits the width', () => {
  const base = 'https://tcgplayer-cdn.tcgplayer.com/product/715054';
  expect(tcgplayerImage('715054', 240)).toBe(`${base}_200w.jpg`);
  expect(tcgplayerImage('715054', 480)).toBe(`${base}_in_1000x1000.jpg`);
  expect(tcgplayerImage('715054', 960)).toBe(`${base}_in_1000x1000.jpg`);
});

test('refuses anything but a product number', () => {
  for (const ref of ['', '../715054', '715054/x', '715054?x=1', 'abc', '71\n5']) {
    expect(tcgplayerImage(ref, 240)).toBeNull();
  }
});

test('links only to products that are known', () => {
  expect(productLinks('CyberpunkTCG', { cardmarket: 905257, tcgplayer: 715054 })).toEqual([
    { label: 'Cardmarket', url: 'https://www.cardmarket.com/de/CyberpunkTCG/Products?idProduct=905257' },
    { label: 'TCGplayer', url: 'https://www.tcgplayer.com/product/715054' },
  ]);
  expect(productLinks('CyberpunkTCG', { tcgplayer: 715054 }).map((link) => link.label)).toEqual(['TCGplayer']);
  expect(productLinks('CyberpunkTCG', {})).toEqual([]);
});
