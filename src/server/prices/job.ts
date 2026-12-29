import { dayOf } from '#shared/days.ts';
import { explain } from '../jobs/errors.ts';
import { readPricesInfo, writePricesInfo } from '../jobs/info.ts';
import type { Work, WorkResult } from '../jobs/work.ts';
import { loadCardmarket } from './cardmarket.ts';
import { loadTcgplayer } from './tcgplayer.ts';

/**
 * The daily prices of a game. Cardmarket decides about success; dollar prices only fill gaps, so their failure is
 * noted and nothing more, unless the game has no other source.
 * `wanted` lists the products whose dollar price is needed, for games that do not load all of them.
 */
export const runPrices = async (work: Work, wanted: readonly number[]): Promise<WorkResult> => {
  const { db, module, now } = work;
  const { cardmarket, tcgplayer } = module.prices;
  const game = module.meta.id;
  if (!cardmarket && !tcgplayer) return { changed: false, message: 'Für dieses Spiel gibt es keine Preisquelle.' };

  let euro: WorkResult | null = null;
  let euroFailure: unknown;
  if (cardmarket) {
    try {
      euro = await loadCardmarket(work, cardmarket);
    } catch (error) {
      euroFailure = error;
    }
  }

  const notes: string[] = [];
  let dollars = 0;
  if (tcgplayer) {
    try {
      dollars = await loadTcgplayer(work, tcgplayer, wanted);
    } catch (error) {
      work.signal.throwIfAborted();
      if (!cardmarket) throw error;
      notes.push(`Die Dollarpreise sind unvollständig: ${explain(error)}`);
      work.events.note(notes[0]!);
    }
  }
  db.pragma('wal_checkpoint(TRUNCATE)');
  if (euroFailure) throw euroFailure;

  if (euro) {
    const info = readPricesInfo(db, game);
    if (info) writePricesInfo(db, game, { ...info, notes });
    return euro;
  }
  writePricesInfo(db, game, { day: dayOf(now()), file: null, notes });
  return {
    changed: true,
    message: dollars === 1 ? '1 Dollarpreis übernommen.' : `${dollars} Dollarpreise übernommen.`,
  };
};
