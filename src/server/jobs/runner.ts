import path from 'node:path';
import type { JobState } from '#shared/api.ts';
import { dayOf } from '#shared/days.ts';
import { snapshotDay } from '../collection/snapshot.ts';
import type { AppContext } from '../context.ts';
import { log } from '../log.ts';
import { wantedProducts } from '../prices/wanted.ts';
import { runAssets, runFingerprints } from '../scan/jobs.ts';
import { runBackup } from './backup.ts';
import { runInChild } from './child-process.ts';
import { explain, JobError } from './errors.ts';
import { type Supervised, supervise } from './supervise.ts';
import type { JobId, JobOutcome, Jobs } from './types.ts';
import type { WorkEvents, WorkResult } from './work.ts';

const STOPPED = 'Durch das Beenden von Kartei unterbrochen.';

interface JobOptions {
  /** Program of the child process. */
  childFile?: string;
  /** A job without a sign of life for this long counts as hanging. */
  silenceMs?: number;
}

export const createJobs = (
  base: Omit<AppContext, 'jobs'>,
  { childFile = path.join(import.meta.dirname, 'child.ts'), silenceMs = 5 * 60_000 }: JobOptions = {},
): Jobs => {
  const { db, games, config } = base;
  const labels = new Map<JobId, string>([
    ['assets', 'Kartenerkennung laden'],
    ...games.flatMap(({ meta }): [JobId, string][] => [
      [`catalog:${meta.id}`, `Katalog ${meta.name}`],
      [`prices:${meta.id}`, `Preise ${meta.name}`],
    ]),
    ['fingerprints', 'Neue Kartenbilder einlesen'],
    ['backup', 'Sicherung'],
  ]);

  const states = new Map<JobId, JobState>();
  db.prepare(`UPDATE main.job SET state = 'failed', message = ? WHERE state = 'running'`).run(
    'Durch einen Neustart unterbrochen.',
  );
  for (const row of db.prepare('SELECT id, state, message, finished_at FROM main.job').all() as {
    id: JobId;
    state: 'done' | 'failed';
    message: string | null;
    finished_at: string;
  }[]) {
    const label = labels.get(row.id);
    if (!label) continue;
    const { id, state, message } = row;
    states.set(id, { id, label, state, progress: null, message, startedAt: null, finishedAt: row.finished_at });
  }
  /** The day of the last success stays when a later run fails. */
  const save = db.prepare(
    `INSERT INTO main.job (id, state, message, day, finished_at) VALUES (:id, :state, :message, :day, :at)
     ON CONFLICT (id) DO UPDATE SET state = excluded.state, message = excluded.message,
       day = coalesce(excluded.day, day), finished_at = excluded.finished_at`,
  );

  const start = (id: JobId, events: WorkEvents, signal: AbortSignal): Promise<WorkResult> => {
    const summary = async (work: Promise<string> | string): Promise<WorkResult> => ({
      message: await work,
      changed: true,
    });
    if (id === 'assets') return summary(runAssets(base, events.progress, signal));
    if (id === 'fingerprints') return summary(runFingerprints(base, events.progress, signal));
    if (id === 'backup') return summary(runBackup(base));
    const [kind, game] = id.split(':') as ['catalog' | 'prices', string];
    const tcgplayer = games.find((g) => g.meta.id === game)?.prices.tcgplayer;
    const wanted =
      kind === 'prices' && tcgplayer?.load === 'missing' ? wantedProducts(db, game, dayOf(base.now())) : [];
    const task = { kind, game, dataDir: config.dataDir, version: config.version, wanted };
    return runInChild(childFile, task, events, signal);
  };

  /** What the server process does after a success. */
  const followUp = (id: JobId, { changed }: WorkResult): void => {
    // Both bring something that the running recognition does not know yet.
    if (id === 'assets' || (id.startsWith('catalog:') && changed)) {
      base.recogniser.reload().catch((error) => log.error('Die Kartenerkennung ließ sich nicht neu laden', error));
      void run('fingerprints');
    }
    // The backup ends the work of a day. One run only reads a limited number of pictures, so every day continues.
    if (id === 'backup') void run('fingerprints');
    if (id.startsWith('prices:')) {
      try {
        snapshotDay({ ...base, jobs }, dayOf(base.now()));
      } catch (error) {
        log.error('Der Tageswert der Sammlung ließ sich nicht speichern', error);
      }
    }
  };

  const queue: { id: JobId; settle: (outcome: JobOutcome) => void }[] = [];
  const pending = new Map<JobId, Promise<JobOutcome>>();
  let current: Supervised | null = null;
  let stopped = false;

  const perform = async (id: JobId, label: string): Promise<JobOutcome> => {
    const startedAt = base.now().toISOString();
    const state: JobState = {
      id,
      label,
      state: 'running',
      progress: null,
      message: null,
      startedAt,
      finishedAt: null,
    };
    states.set(id, state);
    save.run({ id, state: 'running', message: null, day: null, at: startedAt });
    let outcome: JobOutcome;
    let result: WorkResult | null = null;
    try {
      current = supervise(
        (events, signal) => start(id, events, signal),
        silenceMs,
        ({ note, ...news }) => {
          if (note) log.warn(`${label}: ${note}`);
          else Object.assign(state, news);
        },
      );
      result = await current.result;
      outcome = { ok: true, message: result.message };
      log.info(`${label}: ${outcome.message}`);
    } catch (error) {
      outcome = { ok: false, message: explain(error) };
      if (error instanceof JobError) log.error(`${label}: ${outcome.message}`);
      else log.error(label, error);
    } finally {
      current = null;
    }
    const at = base.now().toISOString();
    Object.assign(state, {
      state: outcome.ok ? 'done' : 'failed',
      progress: null,
      message: outcome.message,
      finishedAt: at,
    });
    save.run({ id, state: state.state, message: state.message, day: outcome.ok ? dayOf(base.now()) : null, at });
    if (result) followUp(id, result);
    return outcome;
  };

  let working: Promise<void> | null = null;
  const work = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { id, settle } = next;
      let outcome: JobOutcome;
      try {
        outcome = await perform(id, labels.get(id)!);
      } catch (error) {
        // For example a full disk while the state is saved.
        log.error(labels.get(id)!, error);
        outcome = { ok: false, message: explain(error) };
        Object.assign(states.get(id)!, { state: 'failed', message: outcome.message });
      }
      pending.delete(id);
      settle(outcome);
    }
    working = null;
  };

  const run: Jobs['run'] = (id) => {
    const joined = pending.get(id);
    if (joined) return joined;
    const label = labels.get(id);
    if (!label) return Promise.resolve({ ok: false, message: 'Diese Aufgabe gibt es nicht.' });
    if (stopped) return Promise.resolve({ ok: false, message: STOPPED });
    const outcome = new Promise<JobOutcome>((settle) => queue.push({ id, settle }));
    pending.set(id, outcome);
    states.set(id, {
      id,
      label,
      state: 'waiting',
      progress: null,
      message: null,
      startedAt: null,
      finishedAt: null,
    });
    working ??= Promise.resolve().then(work);
    return outcome;
  };

  const jobs: Jobs = {
    run,
    states: () => [...labels.keys()].flatMap((id) => states.get(id) ?? []),
    stop: async () => {
      stopped = true;
      for (const { id, settle } of queue.splice(0)) {
        pending.delete(id);
        states.delete(id);
        settle({ ok: false, message: STOPPED });
      }
      current?.cancel(new JobError(STOPPED));
      await working;
    },
  };
  return jobs;
};
