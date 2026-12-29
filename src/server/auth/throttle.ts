import { isIP } from 'node:net';
import { HttpError } from '../http.ts';

const FREE_ATTEMPTS = 5;
const FIRST_WAIT = 30_000;
const LONGEST_WAIT = 15 * 60_000;
const FORGET_AFTER = 60 * 60_000;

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

/** What counts as one address. A connection with IPv6 has a whole network of them, and they share the first half. */
const networkOf = (address: string): string => {
  // An IPv4 client on a socket for both kinds.
  const ip = /^::ffff:([\d.]+)$/i.exec(address)?.[1] ?? address;
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return 'invented';
  const [start = [], end = []] = ip.split('::').map((part) => part.split(':').filter(Boolean));
  return [...start, ...Array(8 - start.length - end.length).fill('0'), ...end].slice(0, 4).join(':');
};

export interface Attempt {
  succeeded(): void;
}

export interface Throttle {
  /** Throws 429 while `who`, for example a name, or the address has to wait. */
  begin(who: string, address?: string): Attempt;
}

/** Slows down guessing. Every attempt counts as failed from its start, so many at once do not slip through. */
export const createThrottle = (now: () => Date): Throttle => {
  // Ordered by the last failure, oldest first. It needs no limit: every entry costs a password check, and there are
  // only so many of those in an hour. With a limit, a flood of invented names would wash out the real ones.
  const failures = new Map<string, Failures>();

  const forgetOld = (time: number) => {
    for (const [key, entry] of failures) {
      if (entry.last + FORGET_AFTER > time) break;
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
    begin(who, address) {
      const time = now().getTime();
      forgetOld(time);
      const addressKey = address && `address:${networkOf(address)}`;
      const keys = addressKey ? [who, addressKey] : [who];
      const wait = Math.max(...keys.map((key) => (failures.get(key)?.blockedUntil ?? 0) - time));
      if (wait > 0) {
        const message = `Zu viele Fehlversuche. Bitte warte noch ${waitingTime(wait)}.`;
        throw new HttpError(429, 'too-many-attempts', message);
      }
      for (const key of keys) count(key, time);
      return {
        succeeded() {
          failures.delete(who);
          const entry = addressKey && failures.get(addressKey);
          if (!entry) return;
          entry.count--;
          entry.blockedUntil = 0;
        },
      };
    },
  };
};
