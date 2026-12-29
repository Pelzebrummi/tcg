import { HttpError } from '../http.ts';

const FREE_ATTEMPTS = 5;
const FIRST_WAIT = 30_000;
const LONGEST_WAIT = 15 * 60_000;
const FORGET_AFTER = 60 * 60_000;
/** Keeps a flood of invented names and addresses from filling the memory. */
const MAX_ENTRIES = 10_000;

interface Failures {
  count: number;
  last: number;
  blockedUntil: number;
}

const waitingTime = (ms: number): string => {
  const seconds = Math.ceil(ms / 1000);
  if (seconds > 60) return `${Math.ceil(seconds / 60)} Minuten`;
  return seconds === 1 ? '1 Sekunde' : `${seconds} Sekunden`;
};

export interface Attempt {
  succeeded(): void;
}

export interface Throttle {
  /** Throws 429 while the name or the address has to wait. */
  begin(name: string, address: string): Attempt;
}

/** Slows down guessing. Every attempt counts as failed from its start, so many at once do not slip through. */
export const createThrottle = (now: () => Date): Throttle => {
  // Ordered by the last failure, oldest first.
  const failures = new Map<string, Failures>();

  const forgetOld = (time: number) => {
    for (const [key, entry] of failures) {
      if (entry.last + FORGET_AFTER > time && failures.size <= MAX_ENTRIES) break;
      failures.delete(key);
    }
  };

  const count = (key: string, time: number) => {
    const number = (failures.get(key)?.count ?? 0) + 1;
    const wait = number < FREE_ATTEMPTS ? 0 : Math.min(LONGEST_WAIT, FIRST_WAIT * 2 ** (number - FREE_ATTEMPTS));
    failures.delete(key);
    failures.set(key, { count: number, last: time, blockedUntil: time + wait });
  };

  return {
    begin(name, address) {
      const time = now().getTime();
      forgetOld(time);
      const nameKey = `name:${name}`;
      const addressKey = `address:${address}`;
      const wait = Math.max(...[nameKey, addressKey].map((key) => (failures.get(key)?.blockedUntil ?? 0) - time));
      if (wait > 0) {
        const message = `Zu viele Fehlversuche. Bitte warte noch ${waitingTime(wait)}.`;
        throw new HttpError(429, 'too-many-attempts', message);
      }
      count(nameKey, time);
      count(addressKey, time);
      return {
        succeeded() {
          failures.delete(nameKey);
          const entry = failures.get(addressKey);
          if (!entry) return;
          entry.count--;
          entry.blockedUntil = 0;
        },
      };
    },
  };
};
