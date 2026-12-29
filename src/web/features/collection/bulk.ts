import type { ChangeResult } from '#shared/api.ts';
import { undoChanges } from '../../app/changes.ts';

/** The server takes no more entries at once. */
const PART = 5000;

/** Changes any number of entries as if it were a single change: all of them or none. */
export const inParts = async (
  ids: readonly number[],
  change: (part: number[]) => Promise<ChangeResult>,
): Promise<ChangeResult[]> => {
  const results: ChangeResult[] = [];
  try {
    for (let at = 0; at < ids.length; at += PART) {
      // Entries that have become equal are one entry now.
      const merged = new Set(results.flatMap(({ removed }) => removed));
      const part = ids.slice(at, at + PART).filter((id) => !merged.has(id));
      if (part.length > 0) results.push(await change(part));
    }
  } catch (error) {
    await undoChanges(results);
    throw error;
  }
  return results;
};
