import type { AppContext } from '../context.ts';
import type { Jobs } from './types.ts';

export const createJobs = (_ctx: Omit<AppContext, 'jobs'>): Jobs => ({
  run: async () => ({ ok: false, message: 'Noch nicht verfügbar.' }),
  states: () => [],
  stop: async () => {},
});
