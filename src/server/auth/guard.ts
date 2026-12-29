import type { FastifyInstance, FastifyRequest } from 'fastify';
import { HttpError } from '../http.ts';
import type { Sessions } from './sessions.ts';

const CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** The matched route counts, because the router also accepts spellings such as /%61pi/. */
const isApi = (request: FastifyRequest): boolean => (request.routeOptions.url ?? request.url).startsWith('/api/');

const sameHost = (request: FastifyRequest, origin: string): boolean => {
  if (!URL.canParse(origin)) return false;
  const { protocol, host } = new URL(origin);
  // Parsing both removes a spelled-out standard port and differences in case.
  const own = `${protocol}//${request.host}`;
  return host !== '' && URL.canParse(own) && new URL(own).host === host;
};

/** Browsers say where a request comes from: always in Origin, over HTTPS also in Sec-Fetch-Site. */
const isForeign = (request: FastifyRequest): boolean => {
  const site = request.headers['sec-fetch-site'];
  if (site !== undefined) return site !== 'same-origin' && site !== 'none';
  const { origin } = request.headers;
  return origin !== undefined && !sameHost(request, origin);
};

/** Protects everything below /api/ that is not marked public, including addresses that do not exist. */
export const registerGuard = (app: FastifyInstance, sessions: Sessions): void => {
  app.addHook('onRequest', async (request, reply) => {
    if (!isApi(request)) return;
    if (CHANGING.has(request.method) && isForeign(request)) {
      throw new HttpError(
        403,
        'foreign-origin',
        'Die Anfrage kam von einer fremden Adresse. Läuft Kartei hinter einem Reverse-Proxy, muss dieser den ursprünglichen Hostnamen weitergeben.',
      );
    }
    if (request.routeOptions.config.public) return;
    const user = sessions.identify(request, reply);
    if (!user) throw new HttpError(401, 'login-required', 'Bitte melde dich an.');
    request.user = user;
  });
};

/** preHandler for routes that only the administrator may use. */
export const requireAdmin = async (request: FastifyRequest): Promise<void> => {
  if (!request.user.admin) throw new HttpError(403, 'admin-only', 'Das darf nur das Hauptkonto.');
};
