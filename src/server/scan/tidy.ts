import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { AppContext } from '../context.ts';
import { log } from '../log.ts';
import { dropFile, OWN_FILE } from './files.ts';

const HOUR = 3_600_000;
/** So long the answer to a confirmation can still be asked for again. */
const CLOSED_DAYS = 7;

/** Removes files of this service that are not needed. Fresh ones may belong to a request that is still running. */
const clear = (dir: string, needed: (name: string, id: string) => boolean): void => {
  for (const name of readdirSync(dir)) {
    const id = OWN_FILE.exec(name)?.[1];
    if (!id || needed(name, id)) continue;
    const file = path.join(dir, name);
    if (Date.now() - statSync(file).mtimeMs > HOUR) dropFile(file);
  }
};

/**
 * Removes what confirmed scans, crashes and deleted accounts leave behind.
 *
 * A photo stays with its entry for as long as undo can bring the entry back. Undo has no end: it restores the rows
 * stored in `change`, and those are never deleted. So only photos that neither an entry nor a change mentions go.
 */
export const tidy = ({ db, paths, now }: Pick<AppContext, 'db' | 'paths' | 'now'>): void => {
  try {
    const oldest = new Date(now().getTime() - CLOSED_DAYS * 24 * HOUR).toISOString();
    db.prepare('DELETE FROM main.scan WHERE closed_at < ?').run(oldest);
    const open = new Set(db.prepare('SELECT id FROM main.scan WHERE closed_at IS NULL').pluck().all());
    clear(paths.scans, (name, id) => open.has(id) && !name.endsWith('.part'));

    const ofEntries = new Set(db.prepare('SELECT photo FROM main.entry WHERE photo IS NOT NULL').pluck().all());
    const inChanges = db.prepare(
      'SELECT 1 FROM main.change WHERE instr(rows_before, :name) OR instr(rows_after, :name) LIMIT 1',
    );
    clear(paths.photos, (name) => ofEntries.has(name) || inChanges.get({ name }) !== undefined);
  } catch (error) {
    log.error('Alte Fotos ließen sich nicht aufräumen', error);
  }
};
