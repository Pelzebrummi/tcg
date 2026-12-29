import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';

/** /api/bootstrap and /api/settings */
export const registerSettings = (_app: FastifyInstance, _ctx: AppContext): void => {};
