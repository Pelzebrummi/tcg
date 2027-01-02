import type { FastifyInstance } from 'fastify';
import type { Status } from '#shared/api.ts';
import { type Day, dayOf, daysBetween, formatDay } from '#shared/days.ts';
import { requireAdmin } from '../auth/guard.ts';
import type { AppContext } from '../context.ts';
import { countPrints, countProducts } from '../db/catalog-writer.ts';
import { notFound } from '../http.ts';
import { lastBackup } from '../jobs/backup.ts';
import { readCatalogInfo, readPricesInfo } from '../jobs/info.ts';
import type { JobId } from '../jobs/types.ts';
import { checkStorage } from './storage.ts';

/** Prices and backups may be this many days old before the owner is told. */
const TOLERATED_DAYS = 3;

const ageWarnings = ({ db, now }: AppContext, games: Status['games'], names: string[], backupDay: Day | null) => {
  const today = dayOf(now());
  const isOld = (day: Day) => daysBetween(day, today) > TOLERATED_DAYS;
  const warnings = games.flatMap(({ priceDay }, i) =>
    priceDay && isOld(priceDay)
      ? [`Die Preise für ${names[i]} sind vom ${formatDay(priceDay)}. Seitdem ist kein Abruf gelungen.`]
      : [],
  );
  if (backupDay) {
    if (isOld(backupDay)) warnings.push(`Die letzte Sicherung ist vom ${formatDay(backupDay)}.`);
  } else {
    const since = db.prepare('SELECT min(created_at) FROM main.user').pluck().get() as string | null;
    if (since && isOld(dayOf(new Date(since)))) warnings.push('Es gibt noch keine Sicherung.');
  }
  return warnings;
};

const readStatus = async (ctx: AppContext): Promise<Status> => {
  const { db, config, paths, now } = ctx;
  const games = ctx.games.map(({ meta: { id } }) => {
    const catalog = readCatalogInfo(db, id);
    const prices = readPricesInfo(db, id);
    return {
      id,
      prints: countPrints(db, id),
      products: countProducts(db, id),
      catalogDay: catalog?.day ?? null,
      priceDay: prices?.day ?? null,
      notes: [...(catalog?.notes ?? []), ...(prices?.notes ?? [])],
    };
  });
  const jobs = ctx.jobs.states();
  const download = jobs.find(({ id, state }) => id === 'assets' && state === 'running');
  const recognition = ctx.recogniser.state();
  const backupDay = lastBackup(paths, dayOf(now()));
  const names = ctx.games.map(({ meta }) => meta.name);
  const { danger, warnings } = await checkStorage(config.dataDir);
  return {
    version: config.version,
    games,
    recognition:
      download && recognition.state === 'missing'
        ? { state: 'downloading', progress: download.progress, message: download.message }
        : recognition,
    jobs,
    backupDay,
    danger,
    warnings: [...warnings, ...ageWarnings(ctx, games, names, backupDay)],
  };
};

/** /api/status and /api/jobs */
export const registerStatus = (app: FastifyInstance, ctx: AppContext): void => {
  app.get('/api/status', () => readStatus(ctx));

  const known = new Set<string>([
    'assets',
    'fingerprints',
    'backup',
    ...ctx.games.flatMap(({ meta }) => [`catalog:${meta.id}`, `prices:${meta.id}`]),
  ]);
  app.post<{ Params: { id: string } }>('/api/jobs/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = request.params;
    if (!known.has(id)) throw notFound('Diese Aufgabe gibt es nicht.');
    // The outcome appears in the status.
    void ctx.jobs.run(id as JobId);
    return reply.status(202).send({ id });
  });
};
