import type { Status } from '#shared/api.ts';
import { addDays, berlinTime, type Day, dayOf, formatDay } from '#shared/days.ts';

/** heute, gestern or 27.12.2026 */
export const dayWord = (day: Day): string => {
  const today = dayOf(new Date());
  return day === today ? 'heute' : day === addDays(today, -1) ? 'gestern' : formatDay(day);
};

const isWord = (day: Day) => dayWord(day) !== formatDay(day);

/** von heute, von gestern or vom 27.12.2026 */
export const fromDay = (day: Day): string => (isWord(day) ? `von ${dayWord(day)}` : `vom ${formatDay(day)}`);

/** Preise von gestern. The oldest of all games count, because they are the ones to know about. Null without prices. */
export const pricesFrom = (games: Status['games']): string | null => {
  const [oldest] = games.flatMap(({ priceDay }) => priceDay ?? []).sort();
  return oldest ? `Preise ${fromDay(oldest)}` : null;
};

/** heute um 04:31 Uhr, gestern um 04:31 Uhr or am 27.12.2026 um 04:31 Uhr */
export const momentWord = (iso: string): string => {
  const { day, hour, minute } = berlinTime(new Date(iso));
  const time = [hour, minute].map((part) => String(part).padStart(2, '0')).join(':');
  return `${isWord(day) ? dayWord(day) : `am ${formatDay(day)}`} um ${time} Uhr`;
};
