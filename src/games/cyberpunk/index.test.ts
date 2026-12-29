import { expect, test } from 'vitest';
import { cyberpunk } from './index.ts';

test('knows where pictures and product pages of a card are', () => {
  expect(cyberpunk.imageUrl('714162', 240)).toBe('https://tcgplayer-cdn.tcgplayer.com/product/714162_200w.jpg');
  const refs = { cardmarket: 12, tcgplayer: 34 };
  expect(cyberpunk.cardLinks({ key: 'cyberpunk/XX01/beta/001', name: 'Kestrel', refs })).toEqual([
    { label: 'Cardmarket', url: 'https://www.cardmarket.com/de/CyberpunkTCG/Products?idProduct=12' },
    { label: 'TCGplayer', url: 'https://www.tcgplayer.com/product/34' },
  ]);
});
