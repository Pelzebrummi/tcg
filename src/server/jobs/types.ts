import type { JobState } from '#shared/api.ts';

/**
 * catalog:<game> imports the catalogue, prices:<game> the daily prices, both in a child process.
 * assets downloads the recognition model, fingerprints computes missing picture fingerprints,
 * backup copies app.db.
 */
export type JobId = `catalog:${string}` | `prices:${string}` | 'assets' | 'fingerprints' | 'backup';

export interface Jobs {
  /** Queues a job. One runs at a time; a job that is already waiting or running is not queued twice. */
  run(id: JobId): Promise<JobOutcome>;
  /** Every known job with its current or last state. */
  states(): JobState[];
  /** Ends the running child process and lets nothing new start. */
  stop(): Promise<void>;
}

export interface JobOutcome {
  ok: boolean;
  message: string;
}
