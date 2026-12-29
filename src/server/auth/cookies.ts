import type { FastifyReply, FastifyRequest } from 'fastify';

/** Browsers keep no cookie longer than this many seconds. */
const LIFETIME = 400 * 24 * 60 * 60;

/** Whoever was last seen before this moment has lost the cookie. */
export const oldestSeen = (now: Date): string => new Date(now.getTime() - LIFETIME * 1000).toISOString();

/** A cookie that lasts and is out of reach for scripts. */
export const lastingCookie = (name: string) => {
  const isSecure = (request: FastifyRequest) => request.protocol === 'https';
  // Browsers ignore the port, and over HTTP they neither send nor replace a Secure cookie. With two names, the same
  // host works with HTTPS and without. The prefix makes sure that no other host has set the cookie.
  const nameFor = (request: FastifyRequest) => (isSecure(request) ? `__Host-${name}` : name);
  const options = (request: FastifyRequest) => ({
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    // Browsers drop Secure cookies that arrive over plain HTTP, as in the home network.
    secure: isSecure(request),
  });
  return {
    read: (request: FastifyRequest): string => request.cookies[nameFor(request)] ?? '',
    write: (request: FastifyRequest, reply: FastifyReply, value: string): void =>
      void reply.setCookie(nameFor(request), value, { ...options(request), maxAge: LIFETIME }),
    clear: (request: FastifyRequest, reply: FastifyReply): void =>
      void reply.clearCookie(nameFor(request), options(request)),
  };
};
