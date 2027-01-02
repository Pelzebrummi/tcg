import type { FastifyInstance } from 'fastify';
import { GAMES } from '#games/index.ts';
import { createApp } from './app.ts';
import { createFolders, loadConfig, paths } from './config.ts';
import type { AppContext } from './context.ts';
import { openDatabases } from './db/open.ts';
import { createJobs } from './jobs/runner.ts';
import { startSchedule } from './jobs/schedule.ts';
import { log } from './log.ts';
import { openOrExplain } from './maintenance.ts';
import { createNet } from './net.ts';
import { IS_DESKTOP } from './place.ts';
import { createRecogniser } from './scan/client.ts';
import { checkStorage } from './status/storage.ts';

const config = loadConfig();
const p = paths(config.dataDir);

/**
 * An empty host stands for all addresses. Unlike '::' it also works when the kernel does not know IPv6.
 * In the desktop program the launcher decides whether phones in the home network may come in.
 */
const listen = (app: FastifyInstance) => app.listen({ host: IS_DESKTOP ? 'localhost' : '', port: config.port });

/** Ends what is running at the moment. */
let stop: () => Promise<void> = async () => {};
let stopping = false;
const end = () => {
  if (stopping) return;
  stopping = true;
  log.info('Kartei wird beendet.');
  // Docker allows ten seconds before it kills the process, and so does the launcher.
  setTimeout(() => process.exit(1), 8000).unref();
  stop().then(
    () => process.exit(0),
    (error) => {
      log.error('Beim Beenden ist etwas schiefgegangen', error);
      process.exit(1);
    },
  );
};
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, end);
// Windows knows no signals. The launcher closes the pipe instead, and that also happens when it dies.
if (IS_DESKTOP) process.stdin.on('end', end).on('error', end).resume();

const open = async () => {
  createFolders(p);
  const db = openDatabases(p);
  try {
    // What is saved has to survive a power cut. The photo of a card, for example, is deleted right afterwards.
    db.pragma('main.synchronous = FULL');
    const net = createNet(config.version);
    const base = { config, paths: p, db, games: GAMES, recogniser: createRecogniser(p), net, now: () => new Date() };
    const ctx: AppContext = { ...base, jobs: createJobs(base) };
    return { ctx, app: await createApp(ctx) };
  } catch (error) {
    db.close();
    throw error;
  }
};

const { ctx, app } = await openOrExplain(open, p, config.version, async (page) => {
  stop = () => page.close();
  await listen(page);
});
await listen(app);
log.info(`Kartei ${config.version} läuft auf Port ${config.port}, Daten in ${config.dataDir}`);
const { danger, warnings } = await checkStorage(config.dataDir);
for (const warning of danger ? [danger, ...warnings] : warnings) log.warn(warning);
const stopSchedule = startSchedule(ctx);
stop = async () => {
  stopSchedule();
  await app.close();
  await Promise.all([ctx.jobs.stop(), ctx.recogniser.stop()]);
  ctx.db.close();
};
