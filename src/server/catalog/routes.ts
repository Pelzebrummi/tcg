import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PriceHistory, PrintAnswer, SearchResult, SetAnswer, SetInfo } from '#shared/api.ts';
import type { AppContext } from '../context.ts';
import { notFound, parse } from '../http.ts';
import { cardIndex } from './card-index.ts';
import { printDetail } from './detail.ts';
import { priceHistory } from './history.ts';
import { searchPrints } from './search.ts';
import { listSetCards, listSets } from './sets.ts';

const key = z.string().min(1).max(300);
/** An empty parameter means the same as a missing one. */
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((value) => value || undefined, schema.optional());

/** /api/catalog/* and /api/prices/history */
export const registerCatalog = (app: FastifyInstance, ctx: AppContext): void => {
  const game = z.enum(ctx.games.map((g) => g.meta.id));
  const lang = z.string().regex(/^[A-Za-z0-9-]{2,20}$/);
  const search = z.object({
    q: z.string().max(200).default(''),
    game: optional(game),
    lang: optional(lang),
    set: optional(key),
    kind: optional(z.enum(['card', 'product'])),
    offset: z.coerce.number().int().min(0).max(10_000_000).default(0),
  });
  const sets = z.object({ game, lang });
  const byKey = z.object({ key });
  const history = z.object({ print: key, variant: key });

  // Takes a moment, so it happens now and not during the first search.
  cardIndex(ctx.db);

  app.get(
    '/api/catalog/search',
    async (request): Promise<SearchResult> => searchPrints(ctx, request.user.id, parse(search, request.query)),
  );
  app.get('/api/catalog/sets', async (request): Promise<SetInfo[]> => {
    const query = parse(sets, request.query);
    return listSets(ctx, request.user.id, query.game, query.lang);
  });
  app.get('/api/catalog/set', async (request): Promise<SetAnswer> => {
    const cards = listSetCards(ctx, request.user.id, parse(byKey, request.query).key);
    if (!cards) throw notFound('Dieses Set steht nicht im Katalog.');
    return cards;
  });
  app.get('/api/catalog/print', async (request): Promise<PrintAnswer> => {
    const detail = printDetail(ctx, request.user.id, parse(byKey, request.query).key);
    if (!detail) throw notFound('Diese Karte steht nicht im Katalog.');
    return detail;
  });
  app.get('/api/prices/history', async (request): Promise<PriceHistory> => {
    const query = parse(history, request.query);
    return priceHistory(ctx, request.user.id, query.print, query.variant);
  });
};
