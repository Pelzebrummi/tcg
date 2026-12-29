import type { GameModule } from '../types.ts';
import { meta } from './meta.ts';

export const cyberpunk: GameModule = {
  meta,
  catalog: { minPrints: 1, version: async () => '', load: async () => {} },
  prices: { cardmarket: null, tcgplayer: null },
  scan: { region: { x0: 0, x1: 1, y0: 0, y1: 1, width: 960, turn: 0 }, fitNumber: () => 0, readsLanguage: false },
  imageUrl: () => null,
  cardLinks: () => [],
};
