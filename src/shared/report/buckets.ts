import { addDays, type Day } from '../days.ts';
import type { FieldId } from './config.ts';
import type { Bucket } from './field.ts';

/** Lower limits in euros. */
const BANDS = [0, 1, 5, 20, 50, 100, 500];

/** Price bands: under 1 €, 1 to 5 € ... from 500 €. An amount equal to a limit belongs to the upper band. */
export const priceBand =
  (field: FieldId) =>
  (cents: number): Bucket => {
    const at = Math.max(
      0,
      BANDS.findLastIndex((euros) => cents >= euros * 100),
    );
    const from = BANDS[at]!;
    const to = BANDS[at + 1];
    return {
      key: String(from),
      label: at === 0 ? `unter ${to} €` : to === undefined ? `ab ${from} €` : `${from} bis ${to} €`,
      order: at,
      filter: {
        field,
        op: 'range',
        min: at === 0 ? null : from * 100,
        max: to === undefined ? null : to * 100 - 1,
      },
    };
  };

/** Small whole numbers such as costs or hit points are groups of their own. */
export const exactly =
  (field: FieldId, label: string, format: (value: number) => string) =>
  (value: number): Bucket => ({
    key: String(value),
    label: `${label}: ${format(value)}`,
    order: value,
    filter: { field, op: 'range', min: value, max: value },
  });

const monthName = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export const month =
  (field: FieldId) =>
  (day: Day): Bucket => {
    const key = day.slice(0, 7);
    const from = `${key}-01`;
    const next = `${addDays(from, 31).slice(0, 7)}-01`;
    return {
      key,
      label: monthName.format(new Date(`${from}T00:00:00Z`)),
      order: Number(key.replace('-', '')),
      filter: { field, op: 'days', from, to: addDays(next, -1) },
    };
  };

export const year =
  (field: FieldId) =>
  (day: Day): Bucket => {
    const key = day.slice(0, 4);
    return {
      key,
      label: key,
      order: Number(key),
      filter: { field, op: 'days', from: `${key}-01-01`, to: `${key}-12-31` },
    };
  };
