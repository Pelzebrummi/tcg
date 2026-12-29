import { EventEmitter } from 'node:events';

/** Browsers and proxies give up on requests that stay silent for a minute or less. */
const LONGEST_MS = 25_000;

export interface Waiting {
  /** Resolves when the photo is finished or gone, when `left` says that the client is, or after 25 seconds. */
  until(id: string, left: AbortSignal): Promise<void>;
  finished(id: string): void;
  stop(): void;
}

/** Requests that are answered only when something happens to their photo. */
export const createWaiting = (): Waiting => {
  const ends = new EventEmitter().setMaxListeners(0);
  return {
    until: (id, left) =>
      new Promise((resolve) => {
        const end = () => {
          clearTimeout(limit);
          ends.off(id, end);
          left.removeEventListener('abort', end);
          resolve();
        };
        const limit = setTimeout(end, LONGEST_MS);
        ends.on(id, end);
        left.addEventListener('abort', end);
      }),
    finished: (id) => void ends.emit(id),
    stop: () => {
      for (const id of ends.eventNames()) ends.emit(id);
    },
  };
};
