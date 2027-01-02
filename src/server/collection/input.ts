import { z } from 'zod';
import { ALL_CONDITIONS } from '#shared/conditions.ts';
import { isDay } from '#shared/days.ts';
import { PRODUCTS } from '#shared/products.ts';
import { badRequest } from '../http.ts';

export const MAX_QUANTITY = 9999;
const MAX_MONEY = 100_000_000;
const MAX_IDS = 5000;

/** What a person reads when a value is refused. */
const RULES: Record<string, string> = {
  quantity: `Stückzahl (1 bis ${MAX_QUANTITY})`,
  count: 'Anzahl der Stücke',
  condition: 'Zustand',
  lang: 'Sprache',
  variantKey: 'Variante',
  printKey: 'Karte oder Produkt',
  grader: 'Grading-Firma (höchstens 20 Zeichen)',
  grade: 'Note (höchstens 20 Zeichen)',
  location: 'Lagerort (höchstens 100 Zeichen)',
  note: 'Notiz (höchstens 2000 Zeichen)',
  paid: 'Kaufpreis (0 bis 1.000.000 €)',
  paidOn: 'Kaufdatum',
  ownPrice: 'eigener Preis (0,01 bis 1.000.000 €)',
  ids: `Auswahl (1 bis ${MAX_IDS} Einträge)`,
  game: 'Spiel',
  name: 'Name (1 bis 200 Zeichen)',
  setName: 'Set (höchstens 200 Zeichen)',
  number: 'Nummer (höchstens 50 Zeichen)',
  rarity: 'Seltenheit (höchstens 100 Zeichen)',
  product: 'Art des Produkts',
  from: 'Zeitraum',
};

/** Like parse() in http.ts, but names the fields the way the form does. */
export const read = <T extends z.ZodType>(schema: T, input: unknown): z.output<T> => {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = result.error.issues.flatMap(({ path }) => {
    const field = path.findLast((part) => typeof part === 'string');
    return (field && RULES[field]) || [];
  });
  throw badRequest(
    fields.length > 0 ? `Bitte prüfen: ${[...new Set(fields)].join(', ')}.` : 'Die Anfrage war ungültig.',
  );
};

// Phones and computers write umlauts differently. Without normalize the same place could exist twice.
const line = (max: number) => z.string().normalize().trim().max(max);
const optionalLine = (max: number) =>
  line(max)
    .transform((text) => text || null)
    .nullable();
const key = z.string().min(1).max(300);
const day = z.string().refine(isDay);

const shared = {
  condition: z.enum(ALL_CONDITIONS),
  grader: optionalLine(20),
  grade: optionalLine(20),
  quantity: z.int().min(1).max(MAX_QUANTITY),
  location: optionalLine(100),
  note: optionalLine(2000),
  paid: z.int().min(0).max(MAX_MONEY).nullable(),
  paidOn: day.nullable(),
  ownPrice: z.int().min(1).max(MAX_MONEY).nullable(),
};
const fields = { ...shared, variantKey: key, lang: key };

const manual = z.object({
  game: key,
  name: line(200).min(1),
  setName: line(200),
  number: optionalLine(50),
  rarity: optionalLine(100),
  product: z.enum(PRODUCTS).nullable().default(null),
});

export const newEntryInput = z
  .object({
    ...z.object(fields).partial().shape,
    printKey: key.optional(),
    manual: manual.optional(),
    requestId: z.string().min(1).max(100),
  })
  .refine((entry) => (entry.printKey === undefined) !== (entry.manual === undefined), { path: ['printKey'] });

export const entryPatchInput = z
  .strictObject({
    ...z.object(fields).partial().shape,
    printKey: key.optional(),
    manual: manual.optional(),
    count: z.int().min(1).max(MAX_QUANTITY).optional(),
    seen: z.string(),
  })
  // It would be unclear whether the quantity is meant for the changed pieces or for the rest.
  .refine((patch) => patch.count === undefined || patch.quantity === undefined, { path: ['count'] })
  .refine((patch) => !patch.manual || (patch.printKey === undefined && patch.count === undefined));

const ids = z.array(z.int().min(1)).min(1).max(MAX_IDS);
export const idsInput = z.object({ ids });
export const bulkPatchInput = z.strictObject({ ids, patch: z.strictObject(shared).partial() });

/** Header idempotency-key, which tells a change that is sent again from another one. */
export const repeatInput = z.string().min(1).max(100).nullable();

/** An id in the address. */
export const idInput = z.object({ id: z.coerce.number().int().min(1) });

export const historyInput = z.object({ entryIds: z.array(z.int()).max(100_000).nullable(), from: day.nullable() });
export const changeInput = z.object({ from: day });

export type EntryChange = Omit<z.output<typeof entryPatchInput>, 'seen' | 'count'>;
export type ManualInput = z.output<typeof manual>;
