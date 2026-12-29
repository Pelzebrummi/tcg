import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { SessionInfo, UserInfo } from '#shared/api.ts';
import type { AppContext } from '../context.ts';
import { badRequest, conflict, HttpError, notFound, parse } from '../http.ts';
import { tidy } from '../scan/tidy.ts';
import { registerGuard, requireAdmin } from './guard.ts';
import { hashPassword, UNKNOWN_PASSWORD, verifyPassword } from './passwords.ts';
import { createSessions } from './sessions.ts';
import { createThrottle } from './throttle.ts';
import {
  addUser,
  allUsers,
  checkNameIsFree,
  hasUsers,
  nameKey,
  publicUser,
  replacePassword,
  userById,
  userByName,
} from './users.ts';

// Only the shape and a limit. What a person can get wrong is checked below, with a helpful message.
const typed = z.string().max(1000);
const credentialsBody = z.object({ name: typed, password: typed });
const changeBody = z.object({ current: typed, next: typed });
const resetBody = z.object({ next: typed });
const idParams = z.object({ id: z.coerce.number().int().positive() });

const validName = (typedName: string): string => {
  const name = typedName.normalize('NFC').trim();
  if (name === '') throw badRequest('Bitte gib einen Namen ein.');
  if (name.length > 40) throw badRequest('Der Name darf höchstens 40 Zeichen haben.');
  return name;
};

const validPassword = (password: string): string => {
  if (password.length < 8) throw badRequest('Das Passwort braucht mindestens 8 Zeichen.');
  if (password.length > 200) throw badRequest('Das Passwort darf höchstens 200 Zeichen haben.');
  return password;
};

const alreadySetUp = () => conflict('Es gibt schon ein Konto. Bitte melde dich an.');

/** Session, setup, login, accounts. Registers the hook that sets request.user and guards every other route. */
export const registerAuth = (app: FastifyInstance, ctx: AppContext): void => {
  const { db } = ctx;
  const sessions = createSessions(ctx);
  const throttle = createThrottle(ctx.now);
  const open = { config: { public: true } };
  const adminOnly = { preHandler: requireAdmin };
  registerGuard(app, sessions);

  const ready = (user: UserInfo): SessionInfo => ({
    state: 'ready',
    user: publicUser(user),
    version: ctx.config.version,
  });

  /** The user, if name and password fit. */
  const authenticate = async (request: FastifyRequest, name: string, password: string) => {
    const attempt = throttle.begin(nameKey(name), request.ip);
    const user = userByName(db, name);
    const fits = await verifyPassword(password, user?.password ?? UNKNOWN_PASSWORD);
    // The account may have been removed or got a new password in the meantime.
    if (!user || !fits || userById(db, user.id)?.password !== user.password) return null;
    attempt.succeeded();
    return user;
  };

  /** The account in the address. `problem` explains why it must not be the own one. */
  const otherUser = (request: FastifyRequest, problem: string): UserInfo => {
    const user = userById(db, parse(idParams, request.params).id);
    if (!user) throw notFound('Dieses Konto gibt es nicht.');
    if (user.id === request.user.id) throw badRequest(problem);
    return user;
  };

  app.get('/api/session', open, async (request, reply): Promise<SessionInfo> => {
    const user = sessions.identify(request, reply);
    if (user) return ready(user);
    return { state: hasUsers(db) ? 'login' : 'setup', user: null, version: ctx.config.version };
  });

  app.post('/api/setup', open, async (request, reply) => {
    if (hasUsers(db)) throw alreadySetUp();
    const body = parse(credentialsBody, request.body);
    const name = validName(body.name);
    const password = await hashPassword(validPassword(body.password));
    // Asked again, because a second request may have been faster. Nothing can come between this and the insert.
    if (hasUsers(db)) throw alreadySetUp();
    const user = addUser(db, name, password, true, ctx.now());
    sessions.start(request, reply, user.id);
    return ready(user);
  });

  app.post('/api/login', open, async (request, reply) => {
    const { name, password } = parse(credentialsBody, request.body);
    const user = await authenticate(request, name, password);
    if (!user) throw new HttpError(401, 'login-failed', 'Name oder Passwort stimmt nicht.');
    sessions.start(request, reply, user.id);
    return ready(user);
  });

  app.post('/api/logout', async (request, reply) => {
    sessions.end(request, reply);
    return reply.status(204).send();
  });

  app.post('/api/password', async (request, reply) => {
    const { current, next } = parse(changeBody, request.body);
    validPassword(next);
    if (!(await authenticate(request, request.user.name, current)))
      throw new HttpError(400, 'wrong-password', 'Das bisherige Passwort stimmt nicht.');
    replacePassword(db, request.user.id, await hashPassword(next), sessions.current(request));
    return reply.status(204).send();
  });

  app.get('/api/users', adminOnly, async (): Promise<UserInfo[]> => allUsers(db).map(publicUser));

  app.post('/api/users', adminOnly, async (request, reply) => {
    const body = parse(credentialsBody, request.body);
    const name = validName(body.name);
    validPassword(body.password);
    checkNameIsFree(db, name);
    const user = addUser(db, name, await hashPassword(body.password), false, ctx.now());
    return reply.status(201).send(user);
  });

  app.delete('/api/users/:id', adminOnly, async (request, reply) => {
    const user = otherUser(request, 'Das eigene Konto lässt sich nicht löschen.');
    db.prepare('DELETE FROM main.user WHERE id = ?').run(user.id);
    // The rows of an account go by themselves, its photos do not.
    tidy(ctx);
    return reply.status(204).send();
  });

  app.post('/api/users/:id/password', adminOnly, async (request, reply) => {
    const user = otherUser(request, 'Für das eigene Passwort ist das bisherige nötig.');
    const { next } = parse(resetBody, request.body);
    replacePassword(db, user.id, await hashPassword(validPassword(next)));
    return reply.status(204).send();
  });
};
