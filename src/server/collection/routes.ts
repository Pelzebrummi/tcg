import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { BulkPatch, Collection, EntryPatch, HistoryPoint, NewEntry, ValueChange } from '#shared/api.ts';
import { dayOf } from '#shared/days.ts';
import type { AppContext } from '../context.ts';
import { notFound } from '../http.ts';
import { undoChange } from './changes.ts';
import { valueHistory } from './history.ts';
import { changeInput, historyInput, idInput, read, repeatInput } from './input.ts';
import { addEntry, listCollection, patchEntries, patchEntry, removeEntries } from './service.ts';
import { valueChange } from './value-change.ts';

/**
 * A tag that changes with every write to either database, whoever made it. It changes more often than the list does,
 * which costs a download now and then, but a stale list can never pass as current.
 */
const versionReader = (ctx: AppContext): ((userId: number) => string) => {
  // SQLite counts from the start of the connection, so the numbers of two server runs must not be compared.
  const run = randomBytes(6).toString('hex');
  const own = ctx.db.prepare('SELECT total_changes()').pluck();
  const others = (schema: 'main' | 'cat') => ctx.db.pragma(`${schema}.data_version`, { simple: true });
  return (userId) => `"${[run, userId, dayOf(ctx.now()), own.get(), others('main'), others('cat')].join('.')}"`;
};

const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif' };

const readPhoto = async (ctx: AppContext, userId: number, name: string): Promise<{ body: Buffer; type: string }> => {
  const missing = notFound('Dieses Foto gibt es nicht.');
  const type = TYPES[/^[\w-]{1,100}\.([a-z]+)$/.exec(name)?.[1] ?? ''];
  if (!type) throw missing;
  if (!ctx.db.prepare('SELECT 1 FROM main.entry WHERE user_id = ? AND photo = ? LIMIT 1').get(userId, name))
    throw missing;
  try {
    return { body: await readFile(path.join(ctx.paths.photos, name)), type };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw missing;
    throw error;
  }
};

/** The same for a request the app sends again because the answer got lost. It is carried out only once. */
const keyOf = ({ headers }: FastifyRequest): string | null => read(repeatInput, headers['idempotency-key'] ?? null);

/** /api/collection, /api/entries, /api/changes, /api/history, /api/photos */
export const registerCollection = (app: FastifyInstance, ctx: AppContext): void => {
  const version = versionReader(ctx);

  app.get('/api/collection', (request, reply) => {
    const { id } = request.user;
    // Read before the list: if something changes in between, the next request fetches it again.
    const tag = version(id);
    // Proxies that compress turn the tag into a weak one, which is why it is weak from the start.
    reply.header('etag', `W/${tag}`).header('cache-control', 'private, no-cache');
    if (request.headers['if-none-match']?.includes(tag)) return reply.status(304).send();
    return reply.send({ rows: listCollection(ctx, id) } satisfies Collection);
  });

  app.post('/api/entries', async (request) => addEntry(ctx, request.user.id, request.body as NewEntry));
  app.patch('/api/entries', async (request) =>
    patchEntries(ctx, request.user.id, request.body as BulkPatch, keyOf(request)),
  );
  app.patch('/api/entries/:id', async (request) =>
    patchEntry(ctx, request.user.id, read(idInput, request.params).id, request.body as EntryPatch, keyOf(request)),
  );
  app.post('/api/entries/remove', async (request) =>
    removeEntries(ctx, request.user.id, request.body as { ids: number[] }, keyOf(request)),
  );
  app.post('/api/changes/:id/undo', async (request) =>
    undoChange(ctx, request.user.id, read(idInput, request.params).id, keyOf(request)),
  );
  app.post(
    '/api/history',
    async (request): Promise<{ points: HistoryPoint[] }> => ({
      points: await valueHistory(ctx, request.user.id, read(historyInput, request.body)),
    }),
  );
  app.get(
    '/api/history/change',
    async (request): Promise<ValueChange> => valueChange(ctx, request.user.id, read(changeInput, request.query).from),
  );

  app.get<{ Params: { photo: string } }>('/api/photos/:photo', async (request, reply) => {
    const { body, type } = await readPhoto(ctx, request.user.id, request.params.photo);
    // The content of a photo never changes.
    return reply.header('cache-control', 'private, max-age=31536000, immutable').type(type).send(body);
  });
};
