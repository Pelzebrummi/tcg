import { type Day, daysBetween } from './days.ts';
import type { Cents } from './money.ts';

/**
 * Why a price deserves a second look.
 * estimate: taken from the Japanese print, because there is no price for this language
 * old: no current price, last known value
 * offer: only an asking price exists, so the card has no value yet
 * held: an implausible jump was held back
 * thin: the sources disagree by more than a factor of two
 */
export type PriceFlag = 'estimate' | 'old' | 'offer' | 'held' | 'thin';

/** One finish of one product as published. Zero and missing both mean "no value". */
export interface RawPrice {
  trend: Cents | null;
  avg7: Cents | null;
  avg30: Cents | null;
  avg: Cents | null;
  low: Cents | null;
}

export interface Valued {
  value: Cents | null;
  flags: PriceFlag[];
}

const known = (n: Cents | null | undefined): n is Cents => typeof n === 'number' && n > 0;

/** The one rule that turns published figures into the value used everywhere in the app. */
export const marketValue = (raw: RawPrice): Valued => {
  const seen = [raw.trend, raw.avg7, raw.avg30].filter(known).sort((a, b) => a - b);
  const [a, b, c] = seen;
  if (a === undefined) {
    if (known(raw.avg)) return { value: raw.avg, flags: [] };
    return { value: null, flags: known(raw.low) ? ['offer'] : [] };
  }
  const flags: PriceFlag[] = seen.at(-1)! > 2 * a ? ['thin'] : [];
  if (c !== undefined) return { value: b!, flags };
  if (b !== undefined) return { value: b > 3 * a ? a : Math.round((a + b) / 2), flags };
  return { value: a, flags };
};

/** Largest number of days an implausible new price is ignored. After that it counts as real. */
const HOLD_DAYS = 7;

/**
 * Keeps yesterday's value when today's is absurd. Published figures contain slips such as 0.02 € for a 500 € card.
 * `previous.day` is the last day on which the previous value was confirmed.
 */
export const holdBack = (previous: { value: Cents; day: Day } | null, next: Valued, today: Day): Valued => {
  if (!previous || next.value === null || previous.value < 500) return next;
  const absurd = next.value * 5 < previous.value || next.value > previous.value * 5;
  if (!absurd || daysBetween(previous.day, today) > HOLD_DAYS) return next;
  return { value: previous.value, flags: ['held'] };
};
