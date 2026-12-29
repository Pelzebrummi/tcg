import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { SessionInfo, UserInfo } from '#shared/api.ts';
import type { AppContext } from '../context.ts';
import { badRequest, conflict, HttpError, notFound, parse } from '../http.ts';
import { tidy } from '../scan/tidy.ts';
import { createBrowsers } from './browsers.ts';
import { registerGuard, requireAdmin } from './guard.ts';
import { hashPassword, UNKNOWN_PASSWORD, verifyPassword } from './passwords.ts';
import { createSessions } from './sessions.ts';
import { type Attempt, createThrottle } from './throttle.ts';
import {
  addUser,
  allUsers,
  checkNameIsFree,
  hasUsers,
  nameKey,
  publicUser,
  replacePassword,
  type StoredUser,
  userById,
  userByName,
} from './users.ts';

// Only the shape and a limit. What a person can get wrong is checked below, with a helpful message.
const typed = z.string().max(1000);
const credentialsBody = z.object({ name: z.string().max(100), password: typed });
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

/** Two password checks run at a time, see passwords.ts. With this many in all, further strangers are refused. */
const MAX_CHECKS = 22;

/** Session, setup, login, accounts. Registers the hook that sets request.user and guards every other route. */
export const registerAuth = (app: FastifyInstance, ctx: AppContext): void => {
  const { db } = ctx;
  const sessions = createSessions(ctx);
  const browsers = createBrowsers(ctx);
  const throttle = createThrottle(ctx.now);
  const open = { config: { public: true } };
  const adminOnly = { preHandler: requireAdmin };
  registerGuard(app, sessions);

  const ready = (user: UserInfo): SessionInfo => ({
    state: 'ready',
    user: publicUser(user),
    version: ctx.config.version,
  });

  const signIn = (request: FastifyRequest, reply: FastifyReply, user: UserInfo): SessionInfo => {
    sessions.start(request, reply, user.id);
    browsers.remember(request, reply, user.id);
    return ready(user);
  };

  /** Password checks that run or wait. */
  let checks = 0;

  /** Strangers share the attempts for a name. A browser that knows the account has its own, whatever they do. */
  const beginLogin = (request: FastifyRequest, name: string, user: StoredUser | undefined): Attempt => {
    const browser = user && browsers.known(request, user.id);
    if (browser) return throttle.begin(`browser:${browser}`);
    if (checks >= MAX_CHECKS)
      throw new HttpError(429, 'busy', 'Gerade melden sich zu viele gleichzeitig an. Versuche es gleich noch einmal.');
    return throttle.begin(`name:${nameKey(name)}`, request.ip);
  };

  /** The user, if there is one and the password fits. */
  const authenticate = async (user: StoredUser | undefined, password: string, attempt: Attempt) => {
    checks++;
    const fits = await verifyPassword(password, user?.password ?? UNKNOWN_PASSWORD).finally(() => checks--);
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
    return signIn(request, reply, addUser(db, name, password, true, ctx.now()));
  });

  app.post('/api/login', open, async (request, reply) => {
    const { name, password } = parse(credentialsBody, request.body);
    const account = userByName(db, name);
    const user = await authenticate(account, password, beginLogin(request, name, account));
    if (!user) throw new HttpError(401, 'login-failed', 'Name oder Passwort stimmt nicht.');
    return signIn(request, reply, user);
  });

  app.post('/api/logout', async (request, reply) => {
    sessions.end(request, reply);
    return reply.status(204).send();
  });

  app.post('/api/password', async (request, reply) => {
    const { current, next } = parse(changeBody, request.body);
    validPassword(next);
    const session = sessions.current(request);
    // Counted for this session and not for the name, or strangers could prevent the change.
    const attempt = throttle.begin(`session:${session}`);
    // Before the check, so that nothing can happen to the account between check and change.
    const password = await hashPassword(next);
    const user = await authenticate(userById(db, request.user.id), current, attempt);
    if (!user) throw new HttpError(400, 'wrong-password', 'Das bisherige Passwort stimmt nicht.');
    replacePassword(db, user.id, password, session);
    browsers.remember(request, reply, user.id);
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
