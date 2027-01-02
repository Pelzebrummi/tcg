import { setImmediate as nextTurn } from 'node:timers/promises';
import type { Db } from '../db/open.ts';

export interface Picture {
  /** As in the catalogue. */
  image: string;
  game: string;
}

/** So many at once, because the catalogue has 300,000 pictures and the server has to answer meanwhile. */
const PAGE = 20_000;

/** Pictures of cards a table uses and `known` does not have, those of the newest sets first. */
const findIn = async (db: Db, table: 'print' | 'variant', known: ReadonlySet<string>): Promise<Picture[]> => {
  const page = db.prepare(`SELECT DISTINCT image FROM cat.${table} WHERE image > ? ORDER BY image LIMIT ${PAGE}`);
  const users =
    table === 'print'
      ? 'cat.print p ON p.image = wanted.value'
      : 'cat.variant v ON v.image = wanted.value JOIN cat.print p ON p.id = v.print_id';
  const details = db.prepare(
    `SELECT wanted.value AS image, p.game, max(s.released) AS released
     FROM json_each(?) wanted CROSS JOIN ${users} JOIN cat.card_set s ON s.id = p.set_id
     WHERE p.product IS NULL GROUP BY wanted.value`,
  );
  const found: (Picture & { released: string | null })[] = [];
  for (let last = ''; ; await nextTurn()) {
    const images = page.pluck().all(last) as string[];
    const missing = images.filter((image) => !known.has(image));
    found.push(...(details.all(JSON.stringify(missing)) as typeof found));
    if (images.length < PAGE) break;
    last = images.at(-1)!;
  }
  return found.sort((a, b) => (b.released ?? '').localeCompare(a.released ?? ''));
};

/**
 * Pictures of cards that have no fingerprint. Sealed products never get one. Those of prints come first: such a card cannot be recognised,
 * while the picture of a variant only helps to tell it from the usual one.
 */
export const findNewPictures = async (db: Db, known: ReadonlySet<string>): Promise<Picture[]> => {
  const ofPrints = await findIn(db, 'print', known);
  const first = new Set(ofPrints.map(({ image }) => image));
  return [...ofPrints, ...(await findIn(db, 'variant', known)).filter(({ image }) => !first.has(image))];
};
