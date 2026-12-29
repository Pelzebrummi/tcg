/**
 * Runs Kartei on a demo folder, for working on the interface and for tests of whole procedures. Nothing is fetched
 * except card pictures. Jobs only pretend to work, and the recognition answers with cards from the catalogue.
 *
 *   node tools/demo/server.ts <data folder> [--port 4300] [--web 5300] [--scan sure,unsure,none,fail] [--fail backup]
 *
 * --web   also starts Vite there, so the interface follows every change of its files. Without it, dist/ is served.
 * --scan  results of the photos in turn
 * --fail  jobs that do not succeed
 *
 * The folder comes from tools/demo/seed.ts. Every running server needs a folder of its own.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { GAMES } from '#games/index.ts';
import { createApp } from '#server/app.ts';
import { createFolders, loadConfig, paths } from '#server/config.ts';
import type { AppContext } from '#server/context.ts';
import { type Db, openDatabases } from '#server/db/open.ts';
import type { JobId, Jobs } from '#server/jobs/types.ts';
import { log } from '#server/log.ts';
import { createNet } from '#server/net.ts';
import type { Recogniser, Recognition } from '#server/scan/types.ts';
import type { JobState } from '#shared/api.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string', default: '4300' },
    web: { type: 'string' },
    scan: { type: 'string', default: 'sure,sure,unsure,none' },
    fail: { type: 'string', default: '' },
  },
});
const [folder] = positionals;
if (!folder) throw new Error('Aufruf: node tools/demo/server.ts <Datenordner> [--port 4300] [--web 5300]');

const pretendJobs = (failing: string[]): Jobs => {
  const at = new Date(Date.now() - 6 * 3_600_000).toISOString();
  const done = (id: JobId, label: string, message: string): JobState => {
    return { id, label, state: 'done', progress: null, message, startedAt: at, finishedAt: at };
  };
  const states = new Map<string, JobState>(
    [
      done('assets', 'Kartenerkennung laden', 'Die Kartenerkennung ist aktuell.'),
      ...GAMES.flatMap(({ meta }) => [
        done(`catalog:${meta.id}`, `Katalog ${meta.name}`, 'Der Katalog ist aktuell.'),
        done(`prices:${meta.id}`, `Preise ${meta.name}`, 'Die Preise sind aktuell.'),
      ]),
      done('fingerprints', 'Neue Kartenbilder einlesen', 'Alle Kartenbilder sind bekannt.'),
      done('backup', 'Sicherung', 'Die Sammlung ist gesichert.'),
    ].map((state) => [state.id, state]),
  );
  return {
    run: async (id) => {
      const state = states.get(id);
      if (!state) return { ok: false, message: 'Diese Aufgabe gibt es nicht.' };
      const startedAt = new Date().toISOString();
      Object.assign(state, {
        state: 'running',
        progress: null,
        message: 'Wird vorbereitet',
        startedAt,
        finishedAt: null,
      });
      for (let step = 0; step <= 20; step++) {
        await sleep(300);
        Object.assign(state, { progress: step / 20, message: `${step * 5} von 100 Teilen geladen` });
      }
      const ok = !failing.includes(id);
      const message = ok ? 'Alles ist aktuell.' : 'Die Quelle antwortet nicht. Kartei versucht es später noch einmal.';
      Object.assign(state, {
        state: ok ? 'done' : 'failed',
        progress: null,
        message,
        finishedAt: new Date().toISOString(),
      });
      return { ok, message };
    },
    states: () => [...states.values()],
    stop: async () => {},
  };
};

/** Knows no pictures. The same photo always gives the same cards. */
const pretendRecogniser = (db: Db, results: string[]): Recogniser => {
  const owned = db.prepare(
    `SELECT DISTINCT p.id, p.key FROM main.entry e JOIN cat.print p ON p.key = e.print_key
     WHERE p.image IS NOT NULL AND p.card_group IS NOT NULL ORDER BY p.key`,
  );
  const alike = db.prepare(
    `SELECT key FROM (
       SELECT o.key, 1 AS near FROM cat.print p JOIN cat.print o ON o.card_group = p.card_group AND o.game = p.game
       WHERE p.id = :id
       UNION ALL SELECT o.key, 2 FROM cat.print p JOIN cat.print o ON o.set_id = p.set_id WHERE p.id = :id
     ) WHERE key <> :key GROUP BY key ORDER BY min(near), key LIMIT 11`,
  );
  let photos = 0;
  return {
    state: () => ({ state: 'ready', progress: null, message: null }),
    warm: () => {},
    recognise: async (photo): Promise<Recognition> => {
      const result = results[photos++ % results.length];
      await sleep(900);
      if (result === 'fail') throw new Error('Pretended failure');
      if (result === 'none') return { certainty: 'none', lang: null, candidates: [] };
      const cards = owned.all() as { id: number; key: string }[];
      const card = cards[createHash('sha256').update(readFileSync(photo)).digest().readUInt32LE() % cards.length];
      if (!card) return { certainty: 'none', lang: null, candidates: [] };
      const others = alike.pluck().all(card) as string[];
      return {
        certainty: result === 'unsure' ? 'unsure' : 'sure',
        lang: null,
        candidates: [card.key, ...others].map((printKey, rank) => {
          const similarity = (result === 'unsure' ? 0.86 : 0.95) - rank * 0.01;
          const numberFits = rank === 0 && result !== 'unsure';
          return { printKey, variantKey: null, similarity, score: similarity + (numberFits ? 0.1 : 0), numberFits };
        }),
      };
    },
    fingerprint: async () => new Int8Array(512),
    reload: async () => {},
    stop: async () => {},
  };
};

const dataDir = path.resolve(folder);
const p = paths(dataDir);
createFolders(p);
const db = openDatabases(p);
const config = { ...loadConfig(), dataDir, port: Number(values.port) };
const ctx: AppContext = {
  config,
  paths: p,
  db,
  games: GAMES,
  jobs: pretendJobs(values.fail.split(',')),
  recogniser: pretendRecogniser(db, values.scan.split(',')),
  net: createNet(config.version),
  now: () => new Date(),
};
const app = await createApp(ctx);
await app.listen({ host: '::', port: config.port });
log.info(`Demo auf http://localhost:${config.port}, Daten in ${dataDir}`);

if (values.web) {
  // Vite reads the address of the server while it loads its configuration.
  process.env.KARTEI_PORT = values.port;
  const { createServer } = await import('vite');
  // Servers that run side by side must not share this folder.
  const web = await createServer({
    cacheDir: path.join(p.downloads, 'vite'),
    server: { port: Number(values.web), strictPort: true },
  });
  await web.listen();
  log.info(`Oberfläche auf http://localhost:${values.web}`);
}
