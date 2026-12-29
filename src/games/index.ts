import { cyberpunk } from './cyberpunk/index.ts';
import { pokemon } from './pokemon/index.ts';
import type { GameModule } from './types.ts';

/** All games, in the order the app shows them. A new game needs one line here. */
export const GAMES: readonly GameModule[] = [pokemon, cyberpunk];

export const gameById = (id: string): GameModule | undefined => GAMES.find((game) => game.meta.id === id);
