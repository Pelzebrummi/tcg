import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { type Day, daysBetween } from '#shared/days.ts';

/** After waits of 1, 2, 4 days and so on, which add up to four months. */
const MOST_TRIES = 8;

type Failures = Record<string, { tries: number; day: Day }>;

/**
 * Remembers which pictures could not be read. They are tried again on later days, because some appear at the source
 * after their cards, but not for ever.
 */
export const openUnreadable = (dir: string, today: Day) => {
  const file = path.join(dir, 'unreadable.json');
  let failures: Failures;
  try {
    failures = JSON.parse(readFileSync(file, 'utf8')) as Failures;
  } catch {
    failures = {};
  }
  return {
    isDue: (image: string): boolean => {
      const failure = failures[image];
      if (!failure) return true;
      const days = daysBetween(failure.day, today);
      // A failure in the future is from a time when the clock was ahead.
      return failure.tries < MOST_TRIES && (days < 0 || days >= 2 ** (failure.tries - 1));
    },
    add: (image: string): void => {
      failures[image] = { tries: (failures[image]?.tries ?? 0) + 1, day: today };
    },
    remove: (image: string): void => {
      delete failures[image];
    },
    save: (): void => writeFileSync(file, JSON.stringify(failures)),
  };
};
