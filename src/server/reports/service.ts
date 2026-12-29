import type { ReportChange, ReportInput, SavedReport } from '#shared/api.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { isSame } from '#shared/report/same.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { conflict, notFound } from '../http.ts';

type Stored = Omit<SavedReport, 'config'> & { config: string };

const byName = new Intl.Collator('de', { numeric: true });

/**
 * The saved reports. A report of somebody else is treated as if it did not exist.
 *
 * Fields can disappear with a new version. Their ids stay in the configuration: everything that works with it skips
 * them, and the app can tell that a filter is gone.
 */
export const createSavedReports = ({ db, now }: AppContext) => {
  const columns = 'id, name, config, updated_at AS updatedAt';
  const all = db.prepare(`SELECT ${columns} FROM main.report WHERE user_id = ?`);
  const one = db.prepare(`SELECT ${columns} FROM main.report WHERE user_id = ? AND id = ?`);
  const insert = db.prepare(
    `INSERT INTO main.report (user_id, name, config, updated_at) VALUES (?, ?, ?, ?) RETURNING ${columns}`,
  );
  const update = db.prepare(
    `UPDATE main.report SET name = coalesce(?, name), config = coalesce(?, config), updated_at = ?
     WHERE user_id = ? AND id = ? RETURNING ${columns}`,
  );
  const remove = db.prepare('DELETE FROM main.report WHERE user_id = ? AND id = ?');

  const open = (stored: Stored): SavedReport => ({ ...stored, config: JSON.parse(stored.config) });
  const missing = () => notFound('Diese Auswertung gibt es nicht mehr.');

  return {
    list: (userId: number): SavedReport[] =>
      (all.all(userId) as Stored[]).map(open).sort((a, b) => byName.compare(a.name, b.name)),

    create: (userId: number, { name, config }: ReportInput): SavedReport =>
      open(insert.get(userId, name, JSON.stringify(config), now().toISOString()) as Stored),

    change: (userId: number, id: number, { name, config, before }: ReportChange): SavedReport => {
      const stored = one.get(userId, id) as Stored | undefined;
      if (!stored) throw missing();
      if (before && !isSame(open(stored).config, before))
        throw conflict(
          'Diese Auswertung wurde inzwischen auf einem anderen Gerät geändert. ' +
            'Speichere deine als neue Auswertung, dann bleibt beides erhalten.',
        );
      const changed = update.get(name, config && JSON.stringify(config), now().toISOString(), userId, id);
      return open(changed as Stored);
    },

    remove: (userId: number, id: number): void => {
      if (remove.run(userId, id).changes === 0) throw missing();
    },
  };
};

/** A saved report about a set keeps its cards when the catalogue gives the set another key, or divides it. */
export const followMovedSets = (db: Db): void => {
  const isKnown = db.prepare('SELECT 1 FROM cat.card_set WHERE key = ?');
  // The key of a card begins with that of its set and a slash. The next character after the slash is the 0.
  const successors = db
    .prepare(
      `SELECT DISTINCT s.key FROM cat.moved m
       JOIN cat.print p ON p.key = m.new_key JOIN cat.card_set s ON s.id = p.set_id
       WHERE m.old_key > ? || '/' AND m.old_key < ? || '0' ORDER BY s.key`,
    )
    .pluck();
  const follow = (key: string): string[] => {
    const found = isKnown.get(key) ? [] : (successors.all(key, key) as string[]);
    return found.length > 0 ? found : [key];
  };
  const write = db.prepare('UPDATE main.report SET config = ? WHERE id = ?');
  for (const { id, config } of db.prepare('SELECT id, config FROM main.report').all() as Stored[]) {
    const before: ReportConfig = JSON.parse(config);
    const filters = before.filters.map((filter) =>
      filter.field === 'set' && 'values' in filter
        ? { ...filter, values: [...new Set(filter.values.flatMap(follow))] }
        : filter,
    );
    if (!isSame(filters, before.filters)) write.run(JSON.stringify({ ...before, filters }), id);
  }
};
