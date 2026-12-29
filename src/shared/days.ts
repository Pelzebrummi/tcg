/** A calendar day in Europe/Berlin, written YYYY-MM-DD. */
export type Day = string;

const berlin = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export interface BerlinTime {
  day: Day;
  hour: number;
  minute: number;
}

export const berlinTime = (date: Date): BerlinTime => {
  const p: Record<string, string> = {};
  for (const { type, value } of berlin.formatToParts(date)) p[type] = value;
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
};

export const dayOf = (date: Date): Day => berlinTime(date).day;

const MS = 86_400_000;

/** Days since 1970-01-01, the compact form used in the database. */
export const dayNumber = (day: Day): number => Math.round(Date.parse(`${day}T00:00:00Z`) / MS);

export const dayFromNumber = (n: number): Day => new Date(n * MS).toISOString().slice(0, 10);

export const addDays = (day: Day, count: number): Day => dayFromNumber(dayNumber(day) + count);

/** Whole days from a to b; negative when b is earlier. */
export const daysBetween = (a: Day, b: Day): number => dayNumber(b) - dayNumber(a);

export const isDay = (text: unknown): text is Day =>
  typeof text === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(text) &&
  !Number.isNaN(Date.parse(`${text}T00:00:00Z`)) &&
  dayFromNumber(dayNumber(text)) === text;

/** 2026-12-29 becomes 29.12.2026. */
export const formatDay = (day: Day): string => `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
