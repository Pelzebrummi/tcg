/**
 * Kartei for end-to-end tests: the real server with a sample catalogue in a new folder, no accounts, no network. Card
 * pictures are drawn here, and the recognition gives the answers a test has asked for.
 *
 *   node tests/e2e/server.ts <port>
 */
import { rmSync } from 'node:fs';
import sharp from 'sharp';
import { GAMES } from '#games/index.ts';
import { createApp } from '#server/app.ts';
import { loadConfig, paths } from '#server/config.ts';
import type { AppContext } from '#server/context.ts';
import { openDatabases } from '#server/db/open.ts';
import { buildSamples, NOW } from '#server/samples.ts';
import type { Recognition } from '#server/scan/types.ts';

const port = Number(process.argv[2]);
const dataDir = await buildSamples([]);
const p = paths(dataDir);
const db = openDatabases(p);

const drawCard = (url: string): Promise<Buffer> => {
  const name = new URL(url).pathname.split('/').at(-1)!.replace(/\W.*/, '');
  const hue = [...name].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="335">
    <rect width="240" height="335" rx="12" fill="hsl(${hue} 60% 55%)"/>
    <rect x="18" y="40" width="204" height="140" fill="hsl(${hue} 40% 85%)"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
};

const answers: Recognition[] = [];
const nothing: Recognition = { certainty: 'none', lang: null, candidates: [] };

const ctx: AppContext = {
  config: { ...loadConfig(), dataDir, port },
  paths: p,
  db,
  games: GAMES,
  jobs: { run: async () => ({ ok: true, message: '' }), states: () => [], stop: async () => {} },
  recogniser: {
    state: () => ({ state: 'ready', progress: null, message: null }),
    warm: () => {},
    recognise: async () => answers.shift() ?? nothing,
    fingerprint: async () => new Int8Array(512),
    reload: async () => {},
    stop: async () => {},
  },
  net: {
    get: async (url) => new Response(new Uint8Array(await drawCard(url)), { headers: { 'content-type': 'image/png' } }),
    download: async () => {
      throw new Error('There is no network in end-to-end tests');
    },
  },
  now: () => NOW,
};
const app = await createApp(ctx);
app.post<{ Body: Recognition }>('/api/test/next-scan', { config: { public: true } }, (request, reply) => {
  answers.push(request.body);
  return reply.status(204).send();
});
await app.listen({ host: '127.0.0.1', port });
process.send?.('ready');

process.on('disconnect', async () => {
  await app.close();
  db.close();
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  process.exit();
});
