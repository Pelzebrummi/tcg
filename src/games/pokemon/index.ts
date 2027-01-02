import { productLinks, tcgplayerImage } from '../lib/tcgplayer.ts';
import type { GameModule } from '../types.ts';
import { catalog } from './catalog.ts';
import { meta } from './meta.ts';
import { CARDMARKET } from './prices.ts';
import { TCG_CATEGORIES } from './products.ts';
import { scan } from './scan.ts';
import { pictureId } from './variants.ts';

export const pokemon: GameModule = {
  meta,
  catalog,
  prices: { cardmarket: CARDMARKET, tcgplayer: { categories: Object.values(TCG_CATEGORIES), load: 'missing' } },
  scan,
  // Only products have a picture from TCGplayer.
  imageUrl: (ref, width) =>
    pictureId(ref) ? `https://img.cardcorpus.com/s1/${width}/${ref}.avif` : tcgplayerImage(ref, width),
  cardLinks: ({ refs }) => productLinks('Pokemon', refs),
};
