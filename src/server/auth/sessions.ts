import { createHash, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UserInfo } from '#shared/api.ts';
import type { AppContext } from '../context.ts';
import { deviceName } from './device.ts';

const COOKIE = 'kartei_session';
const DAY = 24 * 60 * 60 * 1000;
/** Browsers keep no cookie longer than this. */
const LIFETIME_DAYS = 400;

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export interface Sessions {
  /** The signed-in user of a request. Extends the session at most once a day. */
  identify(request: FastifyRequest, reply: FastifyReply): UserInfo | null;
  /** Signs a user in and replaces the session this browser had before. */
  start(request: FastifyRequest, reply: FastifyReply, userId: number): void;
  end(request: FastifyRequest, reply: FastifyReply): void;
  /** Hash of the request's session, as stored. */
  current(request: FastifyRequest): string;
}

export const createSessions = ({ db, now }: Pick<AppContext, 'db' | 'now'>): Sessions => {
  const find = db.prepare(`
    SELECT user.id, user.name, user.admin, session.seen_at AS seenAt
    FROM main.session JOIN main.user ON user.id = session.user_id
    WHERE session.token_hash = ? AND session.seen_at > ?`);
  const touch = db.prepare('UPDATE main.session SET seen_at = ? WHERE token_hash = ?');
  const insert = db.prepare(
    'INSERT INTO main.session (token_hash, user_id, device, created_at, seen_at) VALUES (?, ?, ?, ?, ?)',
  );
  const remove = db.prepare('DELETE FROM main.session WHERE token_hash = ?');
  const removeExpired = db.prepare('DELETE FROM main.session WHERE seen_at <= ?');

  const oldest = () => new Date(now().getTime() - LIFETIME_DAYS * DAY).toISOString();
  const current = (request: FastifyRequest) => hashToken(request.cookies[COOKIE] ?? '');
  const options = (request: FastifyRequest) => ({
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    // Browsers drop Secure cookies that arrive over plain HTTP, as in the home network.
    secure: request.protocol === 'https',
  });
  const send = (request: FastifyRequest, reply: FastifyReply, token: string) =>
    reply.setCookie(COOKIE, token, { ...options(request), maxAge: LIFETIME_DAYS * 24 * 60 * 60 });

  return {
    current,
    identify(request, reply) {
      const token = request.cookies[COOKIE];
      if (!token) return null;
      const hash = hashToken(token);
      const row = find.get(hash, oldest()) as { id: number; name: string; admin: number; seenAt: string } | undefined;
      if (!row) return null;
      if (now().getTime() - Date.parse(row.seenAt) >= DAY) {
        touch.run(now().toISOString(), hash);
        send(request, reply, token);
      }
      return { id: row.id, name: row.name, admin: row.admin === 1 };
    },
    start(request, reply, userId) {
      remove.run(current(request));
      removeExpired.run(oldest());
      const token = randomBytes(32).toString('base64url');
      const time = now().toISOString();
      insert.run(hashToken(token), userId, deviceName(request.headers['user-agent']), time, time);
      send(request, reply, token);
    },
    end(request, reply) {
      remove.run(current(request));
      reply.clearCookie(COOKIE, options(request));
    },
  };
};
