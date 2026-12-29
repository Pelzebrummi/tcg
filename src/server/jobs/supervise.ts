import { setTimeout as sleep } from 'node:timers/promises';
import { JobError } from './errors.ts';
import type { WorkEvents, WorkResult } from './work.ts';

/** Time a cancelled job gets to end by itself. Stopping the server must not take longer than three seconds. */
const GRACE_MS = 2000;

export interface Supervised {
  result: Promise<WorkResult>;
  cancel(reason: JobError): void;
}

/** Runs a job that may crash, fail or hang. The result always settles, and nothing is reported after that. */
export const supervise = (
  start: (events: WorkEvents, signal: AbortSignal) => Promise<WorkResult>,
  silenceMs: number,
  onNews: (news: Partial<{ progress: number | null; message: string; note: string }>) => void,
): Supervised => {
  const controller = new AbortController();
  const { signal } = controller;
  let settled = false;
  const cancel = (reason: JobError) => controller.abort(reason);
  const giveUp = () => cancel(new JobError('Die Aufgabe hat nicht mehr reagiert und wurde abgebrochen.'));
  let watchdog = setTimeout(giveUp, silenceMs);
  const alive = () => {
    clearTimeout(watchdog);
    if (!settled) watchdog = setTimeout(giveUp, silenceMs);
  };
  const events: WorkEvents = {
    alive,
    progress: (progress, message) => {
      alive();
      if (!settled) onNews({ progress, message });
    },
    note: (note) => {
      alive();
      if (!settled) onNews({ note });
    },
  };

  const abandoned = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => void sleep(GRACE_MS).then(() => reject(signal.reason)), { once: true });
  });
  const run = async () => {
    try {
      return await Promise.race([start(events, signal), abandoned]);
    } catch (error) {
      throw signal.aborted ? signal.reason : error;
    } finally {
      settled = true;
      clearTimeout(watchdog);
    }
  };
  return { result: run(), cancel };
};
