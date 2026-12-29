import { GAMES } from '#games/index.ts';
import { createApp } from './app.ts';
import { createFolders, loadConfig, paths } from './config.ts';
import type { AppContext } from './context.ts';
import { MigrationError, openDatabases } from './db/open.ts';
import { createJobs } from './jobs/runner.ts';
import { startSchedule } from './jobs/schedule.ts';
import { log } from './log.ts';
import { createMaintenanceApp } from './maintenance.ts';
import { createNet } from './net.ts';
import { createRecogniser } from './scan/client.ts';

const config = loadConfig();
const p = paths(config.dataDir);
const listen = { host: '::', port: config.port };

/** Stops within the ten seconds Docker allows before it kills the process. */
const onStop = (stop: () => Promise<void>) => {
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.on(signal, () => {
      if (stopping) return;
      stopping = true;
      log.info('Kartei wird beendet.');
      setTimeout(() => process.exit(1), 8000).unref();
      stop().then(
        () => process.exit(0),
        (error) => {
          log.error('Beim Beenden ist etwas schiefgegangen', error);
          process.exit(1);
        },
      );
    });
  }
};

const start = async () => {
  createFolders(p);
  const db = openDatabases(p);
  const net = createNet(config.version);
  const base = { config, paths: p, db, games: GAMES, recogniser: createRecogniser(p), net, now: () => new Date() };
  const ctx: AppContext = { ...base, jobs: createJobs(base) };
  const app = await createApp(ctx);
  await app.listen(listen);
  log.info(`Kartei ${config.version} läuft auf Port ${config.port}, Daten in ${config.dataDir}`);
  const stopSchedule = startSchedule(ctx);
  onStop(async () => {
    stopSchedule();
    await app.close();
    await Promise.all([ctx.jobs.stop(), ctx.recogniser.stop()]);
    db.close();
  });
};

try {
  await start();
} catch (error) {
  if (!(error instanceof MigrationError)) throw error;
  log.error('Die Sammlung konnte nicht geöffnet werden, Kartei zeigt eine Wartungsseite', error);
  const app = createMaintenanceApp(error.message, config.version);
  await app.listen(listen);
  onStop(() => app.close());
}
