import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { GameModule } from '#games/types.ts';
import { type Db, openCatalogDb } from '../db/open.ts';
import { createNet, type Net } from '../net.ts';
import { NOW } from '../testing.ts';
import type { Work } from './work.ts';

// Shared by the tests of jobs and prices. Not imported by the app.

export interface FakeInternet {
  /** Answers by full address. Anything else is answered with 404. */
  pages: Map<string, string | RequestListener>;
  /** Addresses in the order they were asked for. */
  asked: string[];
  /** Address of the local server. It expects the full address, encoded, as the path. */
  origin: string;
  /** The app's real network code, with every address redirected to the local server. */
  net: Net;
  close(): Promise<void>;
}

export const fakeInternet = async (): Promise<FakeInternet> => {
  const pages: FakeInternet['pages'] = new Map();
  const asked: string[] = [];
  const server = createServer((request, response) => {
    const url = decodeURIComponent(request.url!.slice(1));
    asked.push(url);
    const page = pages.get(url);
    if (typeof page === 'function') return void page(request, response);
    response.statusCode = page === undefined ? 404 : 200;
    response.end(page ?? '');
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const local = (url: string) => `${origin}/${encodeURIComponent(url)}`;
  const real = createNet('1.0.0-test', [1, 1]);
  return {
    pages,
    asked,
    origin,
    net: {
      get: (url, options) => real.get(local(url), options),
      download: (url, file, options) => real.download(local(url), file, options),
    },
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
};

/** A game without catalogue and prices, to be completed by the test. */
export const sampleGame = (change: Partial<GameModule> = {}): GameModule => ({
  meta: {
    id: 'pokemon',
    name: 'Pokémon',
    languages: [],
    facets: [],
    categories: {},
    attribution: [],
    requests: [],
    notice: '',
  },
  catalog: { revision: 1, minPrints: 1, version: async () => '1', load: async () => {} },
  prices: { cardmarket: null, tcgplayer: null },
  scan: { region: { x0: 0, x1: 1, y0: 0, y1: 1, width: 960, turn: 0 }, fitNumber: () => 0, readsLanguage: false },
  imageUrl: () => null,
  cardLinks: () => [],
  ...change,
});

export interface TestWork extends Work {
  db: Db;
  progress: [part: number | null, message: string][];
  notes: string[];
  close(): void;
}

/** What a job in the child process works with, on an empty catalogue in its own folder. */
export const testWork = (net: Net, module: GameModule, now = () => NOW): TestWork => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'kartei-work-'));
  const catalogFile = path.join(folder, 'catalog.db');
  const db = openCatalogDb(catalogFile);
  const progress: TestWork['progress'] = [];
  const notes: string[] = [];
  return {
    db,
    catalogFile,
    module,
    net,
    now,
    dir: path.join(folder, 'downloads'),
    signal: new AbortController().signal,
    events: {
      progress: (part, message) => void progress.push([part, message]),
      alive: () => {},
      note: (message) => void notes.push(message),
    },
    progress,
    notes,
    close: () => {
      db.close();
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    },
  };
};
