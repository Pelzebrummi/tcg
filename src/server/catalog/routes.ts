import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';

/** /api/catalog/* and /api/prices/history */
export const registerCatalog = (_app: FastifyInstance, _ctx: AppContext): void => {};
