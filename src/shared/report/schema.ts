import { z } from 'zod';
import { isDay } from '../days.ts';
import type { ReportConfig } from './config.ts';
import { MAX_LEVELS } from './run.ts';

/** Checks a report that comes from outside. Only for the server: the app must not carry zod. */

const field = z.string().min(1).max(100);
const day = z.string().refine(isDay).nullable();
const limit = z.number().nullable();
/** A note is the longest text a card can be found by. */
const LONGEST = 2000;

export const reportConfigSchema: z.ZodType<ReportConfig> = z.object({
  search: z.string().max(200),
  filters: z
    .array(
      z.discriminatedUnion('op', [
        z.object({ field, op: z.enum(['in', 'notIn']), values: z.array(z.string().max(LONGEST)).max(5000) }),
        z.object({ field, op: z.literal('range'), min: limit, max: limit }),
        z.object({ field, op: z.literal('days'), from: day, to: day }),
        z.object({ field, op: z.literal('last'), days: z.number().int().min(1).max(36500) }),
        z.object({ field, op: z.literal('known'), known: z.boolean() }),
      ]),
    )
    .max(100),
  groupBy: z.array(field).max(MAX_LEVELS),
  sort: z.array(z.object({ field, dir: z.enum(['asc', 'desc']) })).max(10),
  columns: z.array(field).max(100),
});
