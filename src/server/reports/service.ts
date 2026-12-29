import type { ReportInput, SavedReport } from '#shared/api.ts';
import type { AppContext } from '../context.ts';
import { notFound } from '../http.ts';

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

    change: (userId: number, id: number, { name, config }: Partial<ReportInput>): SavedReport => {
      const stored = update.get(name, config && JSON.stringify(config), now().toISOString(), userId, id);
      if (!stored) throw missing();
      return open(stored as Stored);
    },

    remove: (userId: number, id: number): void => {
      if (remove.run(userId, id).changes === 0) throw missing();
    },
  };
};
