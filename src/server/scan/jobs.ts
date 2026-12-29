import type { AppContext } from '../context.ts';

/** Reports progress of a job that runs in the server process. */
export type Report = (progress: number | null, message: string) => void;

/** Downloads model, text models and picture fingerprints if they are missing or outdated. Returns a German summary. */
export const runAssets = async (
  _ctx: Omit<AppContext, 'jobs'>,
  _report: Report,
  _signal: AbortSignal,
): Promise<string> => 'Noch nicht verfügbar.';

/** Computes fingerprints for catalogue pictures the downloaded file does not contain. Returns a German summary. */
export const runFingerprints = async (
  _ctx: Omit<AppContext, 'jobs'>,
  _report: Report,
  _signal: AbortSignal,
): Promise<string> => 'Noch nicht verfügbar.';
