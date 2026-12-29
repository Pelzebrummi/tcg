import type { ImageWidth } from '../types.ts';

/** Picture of a product. TCGplayer has 200 pixels wide ones and, as the next useful size, 716 x 1000. */
export const tcgplayerImage = (product: string, width: ImageWidth): string | null =>
  /^\d+$/.test(product)
    ? `https://tcgplayer-cdn.tcgplayer.com/product/${product}_${width === 240 ? '200w' : 'in_1000x1000'}.jpg`
    : null;

/** Product pages for GameModule.cardLinks. `path` is the game's part of the address at Cardmarket, such as Pokemon. */
export const productLinks = (path: string, refs: Record<string, string | number>): { label: string; url: string }[] => [
  ...(refs.cardmarket
    ? [{ label: 'Cardmarket', url: `https://www.cardmarket.com/de/${path}/Products?idProduct=${refs.cardmarket}` }]
    : []),
  ...(refs.tcgplayer ? [{ label: 'TCGplayer', url: `https://www.tcgplayer.com/product/${refs.tcgplayer}` }] : []),
];
