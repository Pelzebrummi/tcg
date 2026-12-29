import type { AppContext } from '../context.ts';
import { installRelease } from './assets.ts';
import { readNewPictures } from './fingerprints.ts';
import { RELEASE, RELEASE_ADDRESS } from './release.ts';

/** Reports progress of a job that runs in the server process. */
export type Report = (progress: number | null, message: string) => void;

/** Downloads model, text models and picture fingerprints if they are missing or outdated. Returns a German summary. */
export const runAssets = (ctx: Omit<AppContext, 'jobs'>, report: Report, signal: AbortSignal): Promise<string> =>
  installRelease(ctx, RELEASE_ADDRESS, RELEASE, report, signal);

/** Computes fingerprints for catalogue pictures the downloaded file does not contain. Returns a German summary. */
export const runFingerprints = (ctx: Omit<AppContext, 'jobs'>, report: Report, signal: AbortSignal): Promise<string> =>
  readNewPictures(ctx, report, signal);
