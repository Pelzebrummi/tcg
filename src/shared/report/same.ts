/** The same text for the same settings, whatever the order of their properties. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, part: unknown) =>
    part !== null && typeof part === 'object' && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );

/** Whether two reports, or parts of them, are set up the same way. */
export const isSame = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);
