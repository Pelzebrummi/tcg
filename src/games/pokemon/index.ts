import type { GameModule } from '../types.ts';
import { catalog } from './catalog.ts';
import { meta } from './meta.ts';
import { CARDMARKET } from './prices.ts';
import { scan } from './scan.ts';
import { pictureId } from './variants.ts';

export const pokemon: GameModule = {
  meta,
  catalog,
  prices: { cardmarket: CARDMARKET, tcgplayer: { categories: [3, 85], load: 'missing' } },
  scan,
  imageUrl: (ref, width) => (pictureId(ref) ? `https://img.cardcorpus.com/s1/${width}/${ref}.avif` : null),
  cardLinks: ({ refs }) =>
    refs.cardmarket
      ? [{ label: 'Cardmarket', url: `https://www.cardmarket.com/de/Pokemon/Products?idProduct=${refs.cardmarket}` }]
      : [],
};
