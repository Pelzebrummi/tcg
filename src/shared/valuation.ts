import type { EntryFields, Settings } from './api.ts';
import type { Condition } from './conditions.ts';
import { type Day, daysBetween } from './days.ts';
import type { Cents } from './money.ts';

/**
 * Why a price deserves a second look.
 * estimate: taken from the Japanese or English card, because there is no price for this language
 * old: no current price, last known value
 * offer: only an asking price exists, so the card has no value yet
 * held: an implausible jump was held back
 * high: it is on offer for less than a fiftieth of the value
 * thin: the published figures disagree by more than a factor of two
 * shared: the marketplace has one price for several editions of the card
 */
export type PriceFlag = 'estimate' | 'old' | 'offer' | 'held' | 'high' | 'thin' | 'shared';

/** Name and explanation of these flags for the owner, wherever a price is shown. */
export const PRICE_FLAGS: Record<PriceFlag, { label: string; text: string }> = {
  estimate: {
    label: 'Schätzung',
    text: 'Für diese Sprache gibt es keinen Preis. Der Wert stammt von derselben Karte in einer anderen Sprache.',
  },
  old: { label: 'Älterer Preis', text: 'Zurzeit gibt es keinen aktuellen Preis. Das ist der letzte bekannte.' },
  offer: { label: 'Nur Angebote', text: 'Bisher gibt es nur Angebotspreise, aber keinen Marktwert.' },
  held: { label: 'Preissprung', text: 'Der neue Preis weicht extrem ab. Bis er sich bestätigt, gilt der alte.' },
  high: {
    label: 'Wohl zu hoch',
    text: 'Zurzeit gibt es Angebote für weniger als ein Fünfzigstel dieses Werts. Ein eigener Preis hat Vorrang.',
  },
  thin: { label: 'Schwankt stark', text: 'Die veröffentlichten Preise liegen weit auseinander.' },
  shared: {
    label: 'Ein Preis für alle Auflagen',
    text: 'Der Marktplatz unterscheidet sie nicht. Frühe Auflagen wie die 1. Edition können deutlich mehr wert sein.',
  },
};

/** Cheaper products get no history of prices. */
export const HISTORY_FROM: Cents = 50;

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

const middle = (raw: RawPrice): Valued => {
  const seen = [raw.trend, raw.avg7, raw.avg30].filter(known).sort((a, b) => a - b);
  const [a, b, c] = seen;
  if (a === undefined) {
    if (known(raw.avg)) return { value: raw.avg, flags: [] };
    return { value: null, flags: known(raw.low) ? ['offer'] : [] };
  }
  const flags: PriceFlag[] = seen.at(-1)! > 2 * a ? ['thin'] : [];
  if (c !== undefined) return { value: b!, flags };
  if (b !== undefined) return { value: b > 3 * a ? a : Math.round((a + b) / 2), flags };
  if (!known(raw.avg)) return { value: a, flags };
  // Sealed products come without averages of 7 and 30 days. Only the overall one shows when their trend has slipped.
  const isFar = Math.max(a, raw.avg) > 2 * Math.min(a, raw.avg);
  return { value: raw.avg > 5 * a ? raw.avg : a, flags: isFar ? ['thin'] : [] };
};

/**
 * The one rule that turns published figures into the value used everywhere in the app. Sales of a dearer version that
 * was filed under the wrong product lift all three figures. Only the offers give that away.
 */
export const marketValue = (raw: RawPrice): Valued => {
  const { value, flags } = middle(raw);
  const isHigh = value !== null && value >= 500 && known(raw.low) && raw.low * 50 < value;
  return { value, flags: isHigh ? ['high', ...flags] : flags };
};

/** Largest number of days an implausible new price is ignored. After that it counts as real. */
const HOLD_DAYS = 7;

/**
 * Keeps yesterday's value when today's is absurd. Published figures contain slips such as 0.02 € for a 500 € card,
 * and 40 € for one of 50 cents. `previous.day` is the last day on which the previous value was confirmed.
 */
export const holdBack = (previous: { value: Cents; day: Day } | null, next: Valued, today: Day): Valued => {
  if (!previous || next.value === null || Math.max(previous.value, next.value) < 500) return next;
  const absurd = next.value * 5 < previous.value || next.value > previous.value * 5;
  if (!absurd || daysBetween(previous.day, today) > HOLD_DAYS) return next;
  return { value: previous.value, flags: ['held'] };
};

/** Published prices are prices of sealed products. What an opened one is worth, only its owner can tell. */
export const hasMarketPrice = (condition: Condition): boolean => condition !== 'OPENED';

/** Share of the market price that a copy counts with, in percent. Own prices and graded cards have no deduction. */
export const shareOf = (
  { condition, grader, ownPrice }: Pick<EntryFields, 'condition' | 'grader' | 'ownPrice'>,
  factors: Settings['factors'],
): number => (factors.on && grader === null && ownPrice === null ? factors.percent[condition] : 100);

/** The part of a value that remains after the deduction for the condition. A card is never worth nothing. */
export const reduce = (value: Cents, percent: number): Cents => Math.max(1, Math.round((value * percent) / 100));
