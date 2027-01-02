import { fork } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  type APIRequestContext,
  type BrowserContext,
  test as base,
  expect,
  type Page,
  request,
} from '@playwright/test';
import { NOW } from '#server/samples.ts';
import type { Recognition } from '#server/scan/types.ts';
import type { ChangeResult, NewEntry } from '#shared/api.ts';

export { expect };

const PASSWORD = 'geheim-genug';

export interface Server {
  url: string;
  /** Afterwards nobody answers at this address any more. */
  stop: () => Promise<void>;
}

const startServer = async (port: number): Promise<Server> => {
  const child = fork(path.join(import.meta.dirname, 'server.ts'), [String(port)], { execArgv: [] });
  const [message] = await Promise.race([
    once(child, 'message'),
    once(child, 'exit').then(([code]) => {
      throw new Error(`The server ended with code ${code}`);
    }),
  ]);
  if (message !== 'ready') throw new Error(`Unexpected message: ${message}`);
  let stopped = false;
  return {
    url: `http://localhost:${port}`,
    stop: async () => {
      if (stopped) return;
      stopped = true;
      const gone = once(child, 'exit');
      child.disconnect();
      await gone;
    },
  };
};

export interface Person {
  name: string;
  password: string;
  /** Requests with the session of this person. */
  api: APIRequestContext;
  /** Adds an entry without using the interface. */
  add: (entry: Partial<NewEntry>) => Promise<ChangeResult>;
  /** What the recognition will say about the next photo. */
  nextScan: (answer: Partial<Recognition>) => Promise<void>;
}

const personOf = async (url: string, api: APIRequestContext, name: string): Promise<Person> => {
  const answer = await api.post(`${url}/api/login`, { data: { name, password: PASSWORD } });
  if (!answer.ok()) throw new Error(`${name} cannot sign in: ${await answer.text()}`);
  let count = 0;
  const post = async (address: string, data: unknown) => {
    const result = await api.post(`${url}${address}`, { data });
    if (!result.ok()) throw new Error(`${address}: ${await result.text()}`);
    return result;
  };
  return {
    name,
    password: PASSWORD,
    api,
    add: async (entry) => (await post('/api/entries', { requestId: `${name}-${++count}`, ...entry })).json(),
    nextScan: async (answer) => {
      await post('/api/test/next-scan', { certainty: 'sure', lang: null, candidates: [], ...answer });
    },
  };
};

const ADMIN = { name: 'Verwaltung', password: PASSWORD };
let people = 0;

/** Signs a browser in with a new account, so tests that share a server do not meet. */
export const signIn = async ({ url }: Server, context: BrowserContext): Promise<Person> => {
  const admin = await request.newContext({ baseURL: url });
  const { state } = (await (await admin.get('/api/session')).json()) as { state: string };
  await admin.post(state === 'setup' ? '/api/setup' : '/api/login', { data: ADMIN });
  const name = `Person ${++people}`;
  const created = await admin.post('/api/users', { data: { name, password: PASSWORD } });
  if (!created.ok()) throw new Error(`No account: ${await created.text()}`);
  await admin.dispose();
  return personOf(url, context.request, name);
};

/** Saves the open report with the buttons of the desktop, or through the menu on the phone. */
export const saveReport = async (page: Page, format: 'PDF' | 'CSV', isMobile: boolean) => {
  const file = page.waitForEvent('download', { timeout: 40_000 });
  if (isMobile) {
    await page.getByRole('button', { name: 'Speichern und teilen' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: `Als ${format}` })
      .click();
    await page.getByRole('button', { name: 'Herunterladen' }).click({ timeout: 30_000 });
  } else await page.getByRole('button', { name: `Als ${format}` }).click();
  const download = await file;
  return { name: download.suggestedFilename(), content: await readFile(await download.path()) };
};

interface Fixtures {
  /** The signed-in owner of the open browser. */
  person: Person;
  /** A server only this test uses, still without accounts. */
  freshServer: Server;
  /** Opens a screen of the app as `person`. */
  open: (address: string) => Promise<Page>;
}

export const test = base.extend<Fixtures, { server: Server }>({
  server: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright wants to see which fixtures are used
    async ({}, use, { workerIndex }) => {
      const server = await startServer(4500 + (workerIndex % 200));
      await use(server);
      await server.stop();
    },
    { scope: 'worker' },
  ],
  baseURL: ({ server }, use) => use(server.url),
  page: async ({ page }, use) => {
    // What the content policy of the server forbids is just missing, and only the console tells of that and of errors.
    const wrong: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) wrong.push(message.text());
    });
    page.on('pageerror', (error) => wrong.push(error.stack ?? error.message));
    await use(page);
    expect(wrong).toEqual([]);
  },
  // biome-ignore lint/correctness/noEmptyPattern: Playwright wants to see which fixtures are used
  freshServer: async ({}, use, { workerIndex }) => {
    const server = await startServer(4700 + (workerIndex % 200));
    await use(server);
    await server.stop();
  },
  person: async ({ server, context }, use) => use(await signIn(server, context)),
  open: async ({ page, person }, use) => {
    // The sample prices are from this day.
    await page.clock.setSystemTime(NOW);
    await use(async (address) => {
      if (!person.name) throw new Error('Nobody is signed in');
      await page.goto(address);
      return page;
    });
  },
});
