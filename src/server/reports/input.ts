import { z } from 'zod';
import type { ExportRequest, ReportChange, ReportInput } from '#shared/api.ts';
import { reportConfigSchema } from '#shared/report/schema.ts';
import { badRequest } from '../http.ts';

const line = (max: number) => z.string().normalize().trim().min(1).max(max);

const input = z.object({ name: line(80), config: reportConfigSchema });
export const reportInput: z.ZodType<ReportInput> = input;
export const reportChange: z.ZodType<ReportChange> = input.extend({ before: reportConfigSchema }).partial();
/** The title of an opened group consists of several names, so it may be longer. */
export const exportInput: z.ZodType<ExportRequest> = z.object({
  title: line(1000),
  format: z.enum(['pdf', 'csv']),
  config: reportConfigSchema,
});

/** Like parse() in http.ts, in words that help the person at the form. */
export const read = <T>(schema: z.ZodType<T>, body: unknown): T => {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const isName = result.error.issues.some(({ path }) => path[0] === 'name');
  throw badRequest(
    isName
      ? 'Bitte gib der Auswertung einen Namen mit höchstens 80 Zeichen.'
      : 'Mit dieser Auswertung stimmt etwas nicht. Bitte stelle sie neu zusammen.',
  );
};
