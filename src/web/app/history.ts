import type { Day } from '#shared/days.ts';
import type { Cents } from '#shared/money.ts';

export const RANGES = [
  { id: '30', label: '30 Tage' },
  { id: '90', label: '90 Tage' },
  { id: '365', label: '1 Jahr' },
  { id: 'all', label: 'Alles' },
] as const;
export type Range = (typeof RANGES)[number]['id'];

export interface ValuePoint {
  day: Day;
  value: Cents;
  /** Pieces the value stands for, when it is not the price of one. */
  quantity?: number;
}

/** The points since a day. A value lasts until the next one, so the one that applied on that day opens the line. */
export const pointsSince = <T extends ValuePoint>(points: readonly T[], from: Day): readonly T[] => {
  const later = points.filter(({ day }) => day >= from);
  const before = points[points.length - later.length - 1];
  return !before || later[0]?.day === from ? later : [{ ...before, day: from }, ...later];
};
