import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { GameModule } from '#games/types.ts';
import type { Bootstrap, Settings } from '#shared/api.ts';
import { CONDITIONS } from '#shared/conditions.ts';
import { dayOf } from '#shared/days.ts';
import { writeTransaction } from '../collection/entries.ts';
import { snapshotUser } from '../collection/snapshot.ts';
import type { AppContext } from '../context.ts';
import { parse } from '../http.ts';
import { getSettings, mergeSettings } from './service.ts';

const changeOf = (games: readonly GameModule[]) =>
  z
    .strictObject({
      preferredLang: z
        .strictObject(
          Object.fromEntries(games.map(({ meta }) => [meta.id, z.enum(meta.languages.map((lang) => lang.code))])),
        )
        .partial(),
      defaultCondition: z.enum(CONDITIONS),
      keepPhotos: z.boolean(),
      seriesMode: z.boolean(),
      factors: z
        .strictObject({ on: z.boolean(), percent: z.partialRecord(z.enum(CONDITIONS), z.int().min(0).max(100)) })
        .partial(),
      theme: z.enum(['system', 'light', 'dark']),
    })
    .partial();

/** /api/bootstrap and /api/settings */
export const registerSettings = (app: FastifyInstance, ctx: AppContext): void => {
  const change = changeOf(ctx.games);
  const store = ctx.db.prepare('UPDATE main.user SET settings = ? WHERE id = ?');

  app.get(
    '/api/bootstrap',
    async (request): Promise<Bootstrap> => ({
      user: request.user,
      settings: getSettings(ctx.db, request.user.id),
      games: ctx.games.map((game) => game.meta),
      version: ctx.config.version,
    }),
  );

  app.patch('/api/settings', async (request): Promise<Settings> => {
    // mergeSettings also fills up incomplete inner objects, which Partial<Settings> cannot express.
    const wanted = parse(change, request.body) as Partial<Settings>;
    const { id } = request.user;
    return writeTransaction(ctx.db, () => {
      const settings = mergeSettings(getSettings(ctx.db, id), wanted);
      store.run(JSON.stringify(settings), id);
      // The history counts the deductions from today on.
      if (wanted.factors) snapshotUser(ctx.db, id, dayOf(ctx.now()));
      return settings;
    });
  });
};
