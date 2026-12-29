import { readFile } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.ts';
import { parse } from '../http.ts';
import { getImage } from './cache.ts';

const params = z.object({
  game: z.string(),
  width: z.enum(['240', '480', '960']).transform((text) => Number(text) as 240 | 480 | 960),
  ref: z.string(),
});

/** /api/img/:game/:width/:ref */
export const registerImages = (app: FastifyInstance, ctx: AppContext): void => {
  app.get('/api/img/:game/:width/:ref', async (request, reply) => {
    const { game, width, ref } = parse(params, request.params);
    const { file, type } = await getImage(ctx, game, width, ref);
    const bytes = await readFile(file);
    // A picture reference always means the same picture, so the phone never has to ask again.
    return reply.type(type).header('cache-control', 'private, max-age=31536000, immutable').send(bytes);
  });
};
