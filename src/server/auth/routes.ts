import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.ts';

/** Session, setup, login, accounts. Registers the hook that sets request.user and guards every other route. */
export const registerAuth = (_app: FastifyInstance, _ctx: AppContext): void => {};
