import { GAMES } from '#games/index.ts';
import type { Settings } from '#shared/api.ts';
import { DEFAULT_FACTORS } from '#shared/conditions.ts';
import type { Db } from '../db/open.ts';

/** German where a game is printed in German, otherwise its main language. */
const preferredLang = Object.fromEntries(
  GAMES.map(({ meta: { id, languages } }) => [
    id,
    languages.some(({ code }) => code === 'de') ? 'de' : languages[0]!.code,
  ]),
);

export const defaultSettings = (): Settings => ({
  preferredLang,
  defaultCondition: 'NM',
  keepPhotos: true,
  seriesMode: false,
  factors: { on: false, percent: { ...DEFAULT_FACTORS } },
  theme: 'system',
});

/** Stored settings laid over the defaults, so new settings need no migration. */
export const mergeSettings = (base: Settings, change: Partial<Settings>): Settings => ({
  ...base,
  ...change,
  preferredLang: { ...base.preferredLang, ...change.preferredLang },
  factors: { ...base.factors, ...change.factors, percent: { ...base.factors.percent, ...change.factors?.percent } },
});

export const getSettings = (db: Db, userId: number): Settings => {
  const stored = db.prepare('SELECT settings FROM main.user WHERE id = ?').pluck().get(userId) as string | undefined;
  return mergeSettings(defaultSettings(), stored ? (JSON.parse(stored) as Partial<Settings>) : {});
};
