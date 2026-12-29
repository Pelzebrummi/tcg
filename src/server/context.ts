import type { GameModule } from '#games/types.ts';
import type { UserInfo } from '#shared/api.ts';
import type { Config, Paths } from './config.ts';
import type { Db } from './db/open.ts';
import type { Jobs } from './jobs/types.ts';
import type { Net } from './net.ts';
import type { Recogniser } from './scan/types.ts';

/** Everything a feature may use. Passed in, so tests can replace any part. */
export interface AppContext {
  config: Config;
  paths: Paths;
  /** app.db as `main`, catalog.db as `cat` (read only by agreement). */
  db: Db;
  games: readonly GameModule[];
  jobs: Jobs;
  recogniser: Recogniser;
  net: Net;
  now: () => Date;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in user. Set for every route except those with `config: { public: true }`. */
    user: UserInfo;
  }
  interface FastifyContextConfig {
    /** Reachable without signing in. */
    public?: boolean;
  }
}
