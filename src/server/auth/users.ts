import type { UserInfo } from '#shared/api.ts';
import type { Db } from '../db/open.ts';
import { conflict } from '../http.ts';

export interface StoredUser extends UserInfo {
  password: string;
}

/** Two spellings with the same key are the same name. SQLite itself only ignores the case of A to Z. */
export const nameKey = (name: string): string => name.normalize('NFC').trim().toLowerCase();

const COLUMNS = 'id, name, admin, password';
type Row = Omit<StoredUser, 'admin'> & { admin: number };
const fromRow = (row: Row): StoredUser => ({ ...row, admin: row.admin === 1 });

export const publicUser = ({ id, name, admin }: UserInfo): UserInfo => ({ id, name, admin });

export const allUsers = (db: Db): StoredUser[] =>
  (db.prepare(`SELECT ${COLUMNS} FROM main.user ORDER BY id`).all() as Row[]).map(fromRow);

export const hasUsers = (db: Db): boolean => db.prepare('SELECT 1 FROM main.user LIMIT 1').get() !== undefined;

export const userById = (db: Db, id: number): StoredUser | undefined => {
  const row = db.prepare(`SELECT ${COLUMNS} FROM main.user WHERE id = ?`).get(id) as Row | undefined;
  return row && fromRow(row);
};

export const userByName = (db: Db, name: string): StoredUser | undefined =>
  allUsers(db).find((user) => nameKey(user.name) === nameKey(name));

export const checkNameIsFree = (db: Db, name: string): void => {
  if (userByName(db, name)) throw conflict('Diesen Namen gibt es schon.');
};

export const addUser = (db: Db, name: string, password: string, admin: boolean, now: Date): UserInfo => {
  checkNameIsFree(db, name);
  const { lastInsertRowid } = db
    .prepare('INSERT INTO main.user (name, password, admin, created_at) VALUES (?, ?, ?, ?)')
    .run(name, password, admin ? 1 : 0, now.toISOString());
  return { id: Number(lastInsertRowid), name, admin };
};

/** Stores a new password. Browsers with the old one are signed out, except the session with the hash `keep`. */
export const replacePassword = (db: Db, userId: number, password: string, keep = ''): void => {
  db.transaction(() => {
    db.prepare('UPDATE main.user SET password = ? WHERE id = ?').run(password, userId);
    db.prepare('DELETE FROM main.session WHERE user_id = ? AND token_hash <> ?').run(userId, keep);
    db.prepare('DELETE FROM main.known_browser WHERE user_id = ?').run(userId);
  })();
};
