import { inspect } from 'node:util';

/** Readable lines for `docker logs`, in German because the owner reads them. */
const line = (level: string, message: string) =>
  `${new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' })} ${level} ${message}`;

const detail = (error: unknown): string => {
  if (error === undefined) return '';
  // With the cause and its code. A full disk, for example, is not in the message of the error itself.
  if (error instanceof Error) return `: ${inspect(error)}`;
  return `: ${String(error)}`;
};

export const log = {
  info: (message: string) => console.log(line('Info  ', message)),
  warn: (message: string, error?: unknown) => console.warn(line('Achtung', message + detail(error))),
  error: (message: string, error?: unknown) => console.error(line('Fehler', message + detail(error))),
};
