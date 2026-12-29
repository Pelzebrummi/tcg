import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { inject } from 'vitest';
import { GAMES } from '#games/index.ts';
import type { UserInfo } from '#shared/api.ts';
import { createFolders, paths } from './config.ts';
import type { AppContext } from './context.ts';
import { openDatabases } from './db/open.ts';
import { registerErrors } from './http.ts';
import type { JobId } from './jobs/types.ts';
import { NOW, OWNER } from './samples.ts';

export * from './samples.ts';

// Shared by the tests of all features. Not imported by the app.

declare module 'vitest' {
  export interface ProvidedContext {
    /** Folder with the databases of buildSamples, see testing-setup.ts. */
    samples: string;
  }
}

export interface TestContext extends AppContext {
  /** Jobs that were requested, in order. */
  requested: JobId[];
  close(): void;
}

/** A complete server context in its own temporary folder, with the sample catalogue, prices and two accounts. */
export const testContext = async (change: Partial<AppContext> = {}): Promise<TestContext> => {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), 'kartei-test-'));
  const p = paths(dataDir);
  createFolders(p);
  // Building them anew for every test would take most of the time.
  const samples = paths(inject('samples'));
  copyFileSync(samples.appDb, p.appDb);
  copyFileSync(samples.catalogDb, p.catalogDb);
  const db = openDatabases(p);

  const requested: JobId[] = [];
  const unavailable = async (): Promise<never> => {
    throw new Error('not available in this test');
  };
  return {
    config: { dataDir, port: 0, version: '1.0.0-test', webDir: path.join(dataDir, 'no-web') },
    paths: p,
    db,
    games: GAMES,
    jobs: {
      run: async (id) => {
        requested.push(id);
        return { ok: true, message: '' };
      },
      states: () => [],
      stop: async () => {},
    },
    recogniser: {
      state: () => ({ state: 'ready', progress: null, message: null }),
      warm: () => {},
      recognise: unavailable,
      fingerprint: unavailable,
      reload: async () => {},
      stop: async () => {},
    },
    net: { get: unavailable, download: unavailable },
    now: () => NOW,
    ...change,
    requested,
    close: () => {
      db.close();
      rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    },
  };
};

/** The routes of single features with a signed-in user, without the real login. */
export const testServer = (
  ctx: AppContext,
  register: ((app: FastifyInstance, ctx: AppContext) => void)[],
  user: UserInfo = OWNER,
): FastifyInstance => {
  const app = Fastify({ bodyLimit: 2 * 1024 * 1024 });
  registerErrors(app);
  app.addHook('onRequest', async (request) => {
    request.user = user;
  });
  for (const add of register) add(app, ctx);
  return app;
};
