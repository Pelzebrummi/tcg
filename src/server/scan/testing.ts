import { existsSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { vi } from 'vitest';
import type { ScanInfo, Status, UserInfo } from '#shared/api.ts';
import { registerCollection } from '../collection/routes.ts';
import { GUEST, NOW, OWNER, type TestContext, testContext, testServer } from '../testing.ts';
import { registerScans } from './routes.ts';
import type { Recognition } from './types.ts';

// Shared by the tests of the scan service. Not imported by the app.

export const CARD = 'pokemon/german/perfect-order/012';
export const OTHER_CARD = 'pokemon/german/perfect-order/120';

export const PHOTO = await sharp({ create: { width: 60, height: 84, channels: 3, background: '#336699' } })
  .jpeg()
  .toBuffer();

/** The id a phone would pick for its photo number `n`. */
export const idOf = (n: number): string => n.toString(16).padStart(32, '0');

/** A clear result with the given prints, best first. */
export const found = (...printKeys: string[]): Recognition => ({
  certainty: 'sure',
  lang: 'de',
  candidates: printKeys.map((printKey, rank) => {
    const numberFits = rank === 0;
    return { printKey, variantKey: null, similarity: 0.95, score: numberFits ? 1.05 : 0.95, numberFits };
  }),
});

interface Ask {
  user?: UserInfo;
  body?: object | Buffer;
  type?: string;
}

/** The routes with a pretended recognition, on a server that several people use. */
export class ScanTest {
  readonly ctx: TestContext;
  app: FastifyInstance;
  /** Photos in the order in which they were given to the recognition. */
  readonly asked: { photo: string; stored: boolean; preferredLang: Record<string, string> }[] = [];
  /** What the recognition answers. */
  recognise: () => Promise<Recognition> = async () => found(CARD);
  recognition: Status['recognition']['state'] = 'ready';

  constructor(ctx: TestContext) {
    this.ctx = ctx;
    let time = NOW.getTime();
    // Every photo is a little newer than the one before.
    ctx.now = () => new Date(time++);
    ctx.recogniser = {
      ...ctx.recogniser,
      state: () => ({ state: this.recognition, progress: null, message: null }),
      recognise: (photo, preferredLang) => {
        this.asked.push({ photo: path.basename(photo, '.jpg'), stored: existsSync(photo), preferredLang });
        return this.recognise();
      },
    };
    this.app = this.start();
  }

  /** Another start of the server with the same data. */
  start(): FastifyInstance {
    const app = testServer(this.ctx, [registerScans, registerCollection]);
    app.addHook('onRequest', async (request) => {
      if (request.headers['x-user'] === GUEST.name) request.user = GUEST;
    });
    return app;
  }

  /** One request about photo number `n`, for example ask('POST', 1, '/retry'). */
  async ask<T = ScanInfo>(method: 'GET' | 'PUT' | 'POST' | 'DELETE', n: number, rest = '', ask: Ask = {}) {
    const { user = OWNER, body, type } = ask;
    const answer = await this.app.inject({
      method,
      url: `/api/scans/${idOf(n)}${rest}`,
      headers: { 'x-user': user.name, ...(type && { 'content-type': type }) },
      payload: body,
    });
    return { status: answer.statusCode, body: (answer.body ? answer.json() : null) as T };
  }

  put(n: number, body: Buffer = PHOTO, user = OWNER) {
    return this.ask('PUT', n, '', { user, body, type: 'image/jpeg' });
  }

  /** Waits until the recognition of a photo has ended. */
  ended(n: number, user = OWNER): Promise<ScanInfo> {
    return vi.waitFor(async () => {
      const { body } = await this.ask('GET', n, '', { user });
      if (body.state !== 'done' && body.state !== 'failed') throw new Error(`still ${body.state}`);
      return body;
    });
  }

  /** Where the file of a photo lies: with the scans, with the entries. */
  files(n: number): { scans: boolean; photos: boolean } {
    const { scans, photos } = this.ctx.paths;
    const name = `${idOf(n)}.jpg`;
    return { scans: existsSync(path.join(scans, name)), photos: existsSync(path.join(photos, name)) };
  }

  async close(): Promise<void> {
    await this.app.close();
    this.ctx.close();
  }
}

export const scanTest = async (): Promise<ScanTest> => new ScanTest(await testContext());
