import { ImportRefused } from '../db/catalog-writer.ts';
import { FAULT_MESSAGES, faultOf } from '../faults.ts';
import { HttpError } from '../http.ts';
import { SourceError } from '../net.ts';

/** A job ended early. The message is German and may be shown. */
export class JobError extends Error {}

/** A German explanation for everything that can go wrong in a job. */
export const explain = (error: unknown): string => {
  if ([JobError, SourceError, ImportRefused, HttpError].some((known) => error instanceof known)) {
    return (error as Error).message;
  }
  const fault = faultOf(error);
  if (fault) return FAULT_MESSAGES[fault];
  // Game modules explain in German why they refuse something, with a plain Error.
  if (error instanceof Error && error.constructor === Error && !('code' in error)) return error.message;
  return `Unerwarteter Fehler: ${error instanceof Error ? error.message : String(error)}`;
};
