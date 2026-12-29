import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppContext } from '../context.ts';
import { lastingCookie, oldestSeen } from './cookies.ts';
import { hashToken } from './sessions.ts';

const cookie = lastingCookie('kartei_device');

/** Remembers in which browsers an account was signed in to. Strangers who guess its password cannot lock them out. */
export interface Browsers {
  /** Hash of the token of this browser if it knows the account, otherwise null. */
  known(request: FastifyRequest, userId: number): string | null;
  /** After a sign-in. The browser gets a new token every time, so that a copied one is soon worthless. */
  remember(request: FastifyRequest, reply: FastifyReply, userId: number): void;
}

export const createBrowsers = ({ db, now }: Pick<AppContext, 'db' | 'now'>): Browsers => {
  const find = db.prepare('SELECT 1 FROM main.known_browser WHERE token_hash = ? AND user_id = ? AND seen_at > ?');
  const rename = db.prepare('UPDATE main.known_browser SET token_hash = ? WHERE token_hash = ?');
  const insert = db.prepare(
    'INSERT OR REPLACE INTO main.known_browser (token_hash, user_id, seen_at) VALUES (?, ?, ?)',
  );
  const removeExpired = db.prepare('DELETE FROM main.known_browser WHERE seen_at <= ?');

  return {
    known(request, userId) {
      const hash = hashToken(cookie.read(request));
      return find.get(hash, userId, oldestSeen(now())) ? hash : null;
    },
    remember(request, reply, userId) {
      const token = randomBytes(32).toString('base64url');
      const hash = hashToken(token);
      db.transaction(() => {
        removeExpired.run(oldestSeen(now()));
        // A shared browser stays known to its other accounts.
        rename.run(hash, hashToken(cookie.read(request)));
        insert.run(hash, userId, now().toISOString());
      })();
      cookie.write(request, reply, token);
    },
  };
};
