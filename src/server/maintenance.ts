import Fastify, { type FastifyInstance } from 'fastify';

const html = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Answers every request with an explanation while the collection cannot be opened. The process stays alive, so
 * Watchtower can still deliver the fix; a container in a restart loop would not be updated.
 */
export const createMaintenanceApp = (reason: string, version: string): FastifyInstance => {
  const app = Fastify({ trustProxy: true });
  const page = `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kartei</title>
<style>body{font:17px/1.5 system-ui,sans-serif;margin:0;min-height:100dvh;display:grid;place-content:center;padding:24px;color-scheme:light dark}main{max-width:34rem}code{overflow-wrap:anywhere}</style>
<main><h1>Kartei macht eine Pause</h1><p>Deine Sammlung ist unverändert. Sie konnte nach dem Update nicht geöffnet werden:</p><p><code>${html(reason)}</code></p>
<p>Sobald eine korrigierte Version erscheint, startet die App von selbst wieder. Sicherungen liegen im Datenordner unter <code>backups</code>.</p><p><small>Version ${html(version)}</small></p></main></html>`;
  app.all('/*', async (request, reply) => {
    reply.code(503).header('retry-after', '300').header('cache-control', 'no-store');
    if (request.url.startsWith('/api/')) return { code: 'maintenance', message: reason };
    return reply.type('text/html; charset=utf-8').send(page);
  });
  return app;
};
