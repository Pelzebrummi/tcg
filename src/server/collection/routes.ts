import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';

/** /api/collection, /api/entries, /api/changes, /api/history, /api/photos */
export const registerCollection = (_app: FastifyInstance, _ctx: AppContext): void => {};
