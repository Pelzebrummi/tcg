import { ImportRefused } from '../db/catalog-writer.ts';
import { HttpError } from '../http.ts';
import { SourceError } from '../net.ts';

/** A job ended early. The message is German and may be shown. */
export class JobError extends Error {}

/** A German explanation for everything that can go wrong in a job. */
export const explain = (error: unknown): string => {
  if ([JobError, SourceError, ImportRefused, HttpError].some((known) => error instanceof known)) {
    return (error as Error).message;
  }
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'ENOSPC' || code === 'SQLITE_FULL') return 'Der Speicherplatz reicht nicht aus.';
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS' || code === 'SQLITE_READONLY') {
    return 'Kartei darf im Datenordner nicht schreiben.';
  }
  // Game modules explain in German why they refuse something, with a plain Error.
  if (error instanceof Error && error.constructor === Error && code === undefined) return error.message;
  return `Unerwarteter Fehler: ${error instanceof Error ? error.message : String(error)}`;
};
