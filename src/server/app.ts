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
import { IS_DESKTOP } from './place.ts';
import { registerReports } from './reports/routes.ts';
import { registerScans } from './scan/routes.ts';
import { registerSettings } from './settings/routes.ts';
import { registerStatus } from './status/routes.ts';

/**
 * Names, notes and card texts come from people and from foreign servers. Should one of them ever reach a page as
 * markup, browsers run nothing in it and load nothing from elsewhere.
 */
const CONTENT_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "worker-src 'self'",
  "connect-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  // Photos that are still on their way to the server.
  "img-src 'self' blob: data:",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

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
  const app = Fastify({
    // Behind Tailscale or a reverse proxy, address and protocol of the browser arrive in x-forwarded headers. They are
    // believed only when they come from this machine, another container or the home network.
    // The launcher of the desktop program passes on what phones send as it is, so there they count for nothing.
    trustProxy: IS_DESKTOP ? false : ['loopback', 'linklocal', 'uniquelocal'],
    bodyLimit: 2 * 1024 * 1024,
    // For receiving a request, not for the answer. The app itself gives up on the upload of a photo after 60 s.
    requestTimeout: 120_000,
    forceCloseConnections: true,
  });
  registerErrors(app);
  await app.register(compress, { threshold: 1024 });
  await app.register(cookie);

  app.addHook('onRequest', async (_request, reply) => {
    reply.header('x-kartei-version', ctx.config.version);
    reply.header('content-security-policy', CONTENT_POLICY);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'same-origin');
    reply.header('x-frame-options', 'DENY');
  });
  app.get('/api/health', { config: { public: true } }, async () => {
    ctx.db.prepare('SELECT 1 FROM main.user LIMIT 1').get();
    return { ok: true, version: ctx.config.version };
  });

  // The app comes here when a login page in front of the server, for example Cloudflare Access, wants to be seen. The
  // cookie tells it that the page has let the browser through, so that it does not come again if that changed nothing.
  app.get('/api/return', { config: { public: true } }, (_request, reply) =>
    reply.setCookie('kartei_returned', '1', { path: '/', maxAge: 60, sameSite: 'lax' }).redirect('/'),
  );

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
