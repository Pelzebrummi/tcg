import type { IncomingMessage } from 'node:http';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ChangeResult, ScanConfirmation, ScanInfo } from '#shared/api.ts';
import type { AppContext } from '../context.ts';
import { createScans } from './service.ts';
import { readBody } from './upload.ts';

interface One {
  Params: { id: string };
  Querystring: { wait?: string };
}

/** /api/scans, /api/recognition/warm */
export const registerScans = (app: FastifyInstance, ctx: AppContext): void => {
  const scans = createScans(ctx);
  app.addHook('onReady', async () => scans.start());
  app.addHook('preClose', async () => scans.stop());

  // In a scope of its own, because every other route takes JSON and much less of it.
  app.register(async (upload) => {
    upload.removeAllContentTypeParsers();
    upload.addContentTypeParser('*', (_request: FastifyRequest, body: IncomingMessage) => readBody(body));
    upload.put<One>('/api/scans/:id', async (request): Promise<ScanInfo> => {
      // Nothing is parsed when there is no body.
      const photo = request.body instanceof Buffer ? request.body : Buffer.alloc(0);
      return scans.store(request.user.id, request.params.id, photo);
    });
  });

  app.get('/api/scans', async (request): Promise<ScanInfo[]> => scans.list(request.user.id));
  app.get<One>('/api/scans/:id', async (request): Promise<ScanInfo> => {
    const { id } = request.params;
    return request.query.wait === '1'
      ? scans.getFinished(request.user.id, id, request.signal)
      : scans.get(request.user.id, id);
  });
  app.get<One>('/api/scans/:id/photo', async (request, reply) => {
    const photo = await scans.photo(request.user.id, request.params.id);
    // An id always means the same photo.
    return reply.header('cache-control', 'private, max-age=31536000, immutable').type('image/jpeg').send(photo);
  });
  app.post<One>(
    '/api/scans/:id/retry',
    async (request): Promise<ScanInfo> => scans.retry(request.user.id, request.params.id),
  );
  app.post<One>(
    '/api/scans/:id/confirm',
    async (request): Promise<ChangeResult> =>
      scans.confirm(request.user.id, request.params.id, request.body as ScanConfirmation),
  );
  app.delete<One>('/api/scans/:id', async (request, reply) => {
    scans.discard(request.user.id, request.params.id);
    return reply.status(204).send();
  });

  app.post('/api/recognition/warm', async (_request, reply) => {
    ctx.recogniser.warm();
    return reply.status(204).send();
  });
};
