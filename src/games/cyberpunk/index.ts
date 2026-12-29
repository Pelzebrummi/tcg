import { productLinks, tcgplayerImage } from '../lib/tcgplayer.ts';
import type { GameModule } from '../types.ts';
import { CARDMARKET, catalog, TCG_CATEGORY } from './catalog.ts';
import { meta } from './meta.ts';
import { scan } from './scan.ts';

export const cyberpunk: GameModule = {
  meta,
  catalog,
  prices: { cardmarket: CARDMARKET, tcgplayer: { categories: [TCG_CATEGORY], load: 'always' } },
  scan,
  imageUrl: tcgplayerImage,
  cardLinks: ({ refs }) => productLinks('CyberpunkTCG', refs),
};
