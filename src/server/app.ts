import { existsSync } from 'node:fs';
import path from 'node:path';
import compress from '@fastify/compress';
import cookie from '@fastify/cookie';
import staticFiles from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { registerAuth } from './auth/routes.ts';
import { registerCatalog } from './catalog/routes.ts';
import { registerCollection } from './collection/routes.ts';
import type { AppContext } from './context.ts';
import { notFound, registerErrors } from './http.ts';
import { registerImages } from './images/routes.ts';
import { registerReports } from './reports/routes.ts';
import { registerScans } from './scan/routes.ts';
import { registerSettings } from './settings/routes.ts';
import { registerStatus } from './status/routes.ts';

/** Files whose names contain a hash of their content never change. Everything else is checked on every use. */
const cacheHeader = (file: string): string =>
  file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache';

const registerWeb = async (app: FastifyInstance, webDir: string): Promise<void> => {
  if (!existsSync(path.join(webDir, 'index.html'))) return;
  await app.register(staticFiles, {
    root: webDir,
    wildcard: false,
    cacheControl: false,
    setHeaders: (reply, file) => void reply.header('cache-control', cacheHeader(file)),
  });
  app.setNotFoundHandler({}, (request, reply) => {
    const page =
      request.method === 'GET' && !request.url.startsWith('/api/') && request.headers.accept?.includes('text/html');
    if (!page) throw notFound();
    return reply.header('cache-control', 'no-cache').sendFile('index.html');
  });
};

export const createApp = async (ctx: AppContext): Promise<FastifyInstance> => {
  // Behind Tailscale or a reverse proxy the original protocol arrives in x-forwarded-proto.
  const app = Fastify({ trustProxy: true, bodyLimit: 2 * 1024 * 1024, forceCloseConnections: true });
  registerErrors(app);
  await app.register(compress, { threshold: 1024 });
  await app.register(cookie);

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('x-kartei-version', ctx.config.version);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'same-origin');
    reply.header('x-frame-options', 'DENY');
  });
  app.get('/api/health', { config: { public: true } }, async () => {
    ctx.db.prepare('SELECT 1 FROM main.user LIMIT 1').get();
    return { ok: true, version: ctx.config.version };
  });

  // The app comes here when a login page in front of the server, for example Cloudflare Access, wants to be seen.
  app.get('/api/return', { config: { public: true } }, (_request, reply) => reply.redirect('/'));

  registerAuth(app, ctx);
  registerSettings(app, ctx);
  registerCollection(app, ctx);
  registerCatalog(app, ctx);
  registerImages(app, ctx);
  registerScans(app, ctx);
  registerReports(app, ctx);
  registerStatus(app, ctx);
  await registerWeb(app, ctx.config.webDir);
  return app;
};
