import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ApiError, JobState, ScanInfo } from '#shared/api.ts';
import { HttpError } from '../http.ts';
import { GUEST, setPrice } from '../testing.ts';
import { CARD, found, idOf, OTHER_CARD, PHOTO, type ScanTest, scanTest } from './testing.ts';
import type { Recognition } from './types.ts';

let server: ScanTest;
beforeEach(async () => {
  server = await scanTest();
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await server.close();
});

/** Lets the test decide when the recognition of the next photo ends. */
const holdBack = () => {
  let release: (result: Recognition) => void = () => {};
  server.recognise = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  return (result: Recognition = found(CARD)) => release(result);
};
const list = async () => (await server.app.inject('/api/scans')).json<ScanInfo[]>();

describe('recognition', () => {
  test('a stored photo is recognised in the background and shows the card with its current price', async () => {
    const sent = await server.put(1);
    expect(sent.body).toMatchObject({ id: idOf(1), message: null, certainty: null, candidates: [] });
    const scan = await server.ended(1);
    expect(server.asked).toEqual([{ photo: idOf(1), stored: true, preferredLang: { pokemon: 'de', cyberpunk: 'en' } }]);
    expect(scan).toMatchObject({ state: 'done', certainty: 'sure', lang: 'de', message: null });
    expect(scan.candidates).toMatchObject([
      { print: { key: CARD, name: expect.any(String), variants: [{ price: { value: 450 } }] } },
    ]);
    setPrice(server.ctx.paths, 'cardmarket', 1012, '', 990);
    expect((await server.ended(1)).candidates[0]!.print.variants[0]!.price.value).toBe(990);
  });

  test('photos are recognised one after the other, oldest first, whoever took them', async () => {
    const release = holdBack();
    await server.put(3);
    await server.put(1, PHOTO, GUEST);
    await server.put(2);
    expect((await list()).map(({ id, state }) => [id, state])).toEqual([
      [idOf(3), 'working'],
      [idOf(2), 'waiting'],
    ]);
    for (const n of [3, 1, 2]) {
      await vi.waitFor(() => expect(server.asked.at(-1)!.photo).toBe(idOf(n)));
      release();
    }
    await server.ended(2);
    expect(server.asked).toHaveLength(3);
  });

  test('photos that a restart interrupted are recognised by the next start', async () => {
    holdBack();
    await server.put(1);
    await server.put(2);
    await server.app.close();
    server.recognise = async () => found(CARD);
    server.app = server.start();
    expect((await server.ended(2)).state).toBe('done');
    expect(server.asked.map(({ photo }) => photo)).toEqual([idOf(1), idOf(1), idOf(2)]);
  });

  test('a failure is explained, keeps the photo and can be repeated', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    server.recognise = async () => {
      throw new HttpError(500, 'recognition-failed', 'Die Kartenerkennung ist abgestürzt.');
    };
    await server.put(1);
    expect(await server.ended(1)).toMatchObject({ state: 'failed', message: 'Die Kartenerkennung ist abgestürzt.' });
    expect(errors).not.toHaveBeenCalled();
    server.recognise = async () => {
      throw new TypeError('x is not a function');
    };
    await server.ask('POST', 1, '/retry');
    const second = await server.ended(1);
    expect(second.message).toMatch(/nicht erkannt/);
    expect(errors).toHaveBeenCalledTimes(1);
    expect(server.files(1).scans).toBe(true);
    server.recognise = async () => found(CARD);
    const again = await server.ask('POST', 1, '/retry');
    expect(again.body).toMatchObject({ id: idOf(1), message: null, candidates: [] });
    expect(await server.ended(1)).toMatchObject({ state: 'done', message: null });
  });

  test('goes on by itself after a result could not be written', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    server.ctx.db.exec(`
      CREATE TEMP TRIGGER full BEFORE UPDATE ON main.scan BEGIN SELECT RAISE(FAIL, 'database or disk is full'); END`);
    await server.put(1);
    await server.put(2);
    await vi.waitFor(() => expect(errors).toHaveBeenCalled());
    server.ctx.db.exec('DROP TRIGGER full');
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await list()).map(({ state }) => state)).toEqual(['done', 'done']);
  });

  test('without its models the photo waits, says for what, and starts by itself', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.recognition = 'missing';
    const job: JobState = { id: 'assets', state: 'running', progress: null, message: null, finishedAt: null };
    server.ctx.jobs.states = () => [job];
    expect((await server.put(1)).body).toMatchObject({
      state: 'waiting',
      message: expect.stringMatching(/noch geladen/),
    });
    job.state = 'failed';
    const [scan] = await list();
    expect(scan).toMatchObject({ state: 'waiting', message: expect.stringMatching(/noch einmal/) });
    expect(server.asked).toEqual([]);
    server.recognition = 'ready';
    await vi.advanceTimersByTimeAsync(3000);
    expect((await server.ended(1)).state).toBe('done');
  });

  test('without a catalogue the photo waits too, because nothing would be found', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const job = { id: 'catalog:pokemon', state: 'running' } as JobState;
    server.ctx.jobs.states = () => [job];
    expect((await server.put(1)).body).toMatchObject({ state: 'waiting', message: expect.stringMatching(/Pokémon/) });
    // The other game has to do without this one when its source does not answer.
    job.state = 'failed';
    await vi.advanceTimersByTimeAsync(3000);
    expect((await server.ended(1)).state).toBe('done');
  });
});

describe('the result', () => {
  test('follows renamed prints, leaves out vanished ones and knows no variant that is gone', async () => {
    const result = found('pokemon/german/perfect-order-old/012', CARD, 'pokemon/german/gone/001', OTHER_CARD);
    result.candidates[3]!.variantKey = 'gone';
    server.recognise = async () => result;
    await server.put(1);
    const { certainty, candidates } = await server.ended(1);
    expect(certainty).toBe('sure');
    expect(candidates.map(({ print, variantKey }) => [print.key, variantKey])).toEqual([
      [CARD, null],
      [OTHER_CARD, null],
    ]);
  });

  test('is not certain any more when the best print has vanished', async () => {
    server.recognise = async () => found('pokemon/german/gone/001', CARD);
    await server.put(1);
    expect((await server.ended(1)).certainty).toBe('unsure');
    server.recognise = async () => found('pokemon/german/gone/001');
    await server.put(2);
    expect(await server.ended(2)).toMatchObject({ state: 'done', certainty: 'none', candidates: [] });
  });
});

describe('waiting for the end', () => {
  const wait = (n: number) => server.app.inject(`/api/scans/${idOf(n)}?wait=1`);

  test('answers as soon as the scan is finished', async () => {
    const release = holdBack();
    await server.put(1);
    const waiting = wait(1);
    release();
    expect((await waiting).json()).toMatchObject({ state: 'done', certainty: 'sure' });
    expect((await wait(1)).json()).toMatchObject({ state: 'done' });
  });

  test('ends after 25 seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    holdBack();
    await server.put(1);
    let answered = false;
    const waiting = wait(1).then((answer) => {
      answered = true;
      return answer;
    });
    await vi.advanceTimersByTimeAsync(24_900);
    expect(answered).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect((await waiting).json()).toMatchObject({ state: 'working' });
  });

  test('ends when the photo is discarded or its card found by hand meanwhile', async () => {
    holdBack();
    await server.put(1);
    await server.put(2);
    const waiting = [wait(1), wait(2)];
    await server.ask('DELETE', 1);
    await server.ask('POST', 2, '/confirm', { body: { printKey: CARD } });
    expect((await Promise.all(waiting)).map(({ statusCode }) => statusCode)).toEqual([404, 404]);
  });

  test('ends when the client leaves', async () => {
    const answered: string[] = [];
    server.app.addHook('onSend', async (request) => void answered.push(request.url));
    holdBack();
    await server.put(1);
    await server.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = server.app.server.address() as AddressInfo;
    const url = `/api/scans/${idOf(1)}?wait=1`;
    const request = http.get({ host: '127.0.0.1', port, path: url }).on('error', () => {});
    await sleep(100);
    expect(answered).not.toContain(url);
    request.destroy();
    await vi.waitFor(() => expect(answered).toContain(url));
  });

  test('ends when the server stops, and the photo goes on after the next start', async () => {
    holdBack();
    await server.put(1);
    const waiting = wait(1);
    await sleep(50);
    const began = performance.now();
    await server.app.close();
    expect(performance.now() - began).toBeLessThan(1000);
    expect((await waiting).json()).toMatchObject({ state: 'working' });
  });
});

describe('access', () => {
  test('nobody sees, changes or removes the photos of others', async () => {
    await server.put(1);
    await server.ended(1);
    for (const [method, rest] of [
      ['GET', ''],
      ['GET', '?wait=1'],
      ['GET', '/photo'],
      ['POST', '/retry'],
      ['POST', '/confirm'],
    ] as const) {
      const foreign = await server.ask<ApiError>(method, 1, rest, { user: GUEST });
      const unknown = await server.ask<ApiError>(method, 9, rest, { user: GUEST });
      expect(foreign.status).toBe(404);
      expect(foreign).toEqual(unknown);
    }
    expect((await server.ask('DELETE', 1, '', { user: GUEST })).status).toBe(204);
    expect(server.files(1).scans).toBe(true);
    const guests = await server.app.inject({ url: '/api/scans', headers: { 'x-user': GUEST.name } });
    expect(guests.json()).toEqual([]);
  });

  test('the photo can be looked at until it is discarded', async () => {
    const large = sharp({ create: { width: 1800, height: 2400, channels: 3, background: '#336699' } });
    await server.put(1, await large.jpeg().toBuffer());
    const photo = await server.app.inject(`/api/scans/${idOf(1)}/photo`);
    expect(photo.headers['content-type']).toBe('image/jpeg');
    expect(await sharp(photo.rawPayload).metadata()).toMatchObject({ width: 600, height: 800 });
    expect((await server.ask('DELETE', 1)).status).toBe(204);
    expect(server.files(1).scans).toBe(false);
    expect((await server.app.inject(`/api/scans/${idOf(1)}/photo`)).statusCode).toBe(404);
    expect((await server.ask('DELETE', 1)).status).toBe(204);
    expect(await list()).toEqual([]);
  });

  test('a photo that is discarded while it is being recognised leaves nothing behind', async () => {
    const release = holdBack();
    await server.put(1);
    await server.put(2);
    await server.ask('DELETE', 1);
    release();
    await vi.waitFor(() => expect(server.asked).toHaveLength(2));
    release();
    await server.ended(2);
    expect((await server.ask('GET', 1)).status).toBe(404);
  });
});

test('the recognition gets ready when the scan screen asks for it', async () => {
  server.ctx.recogniser.warm = vi.fn();
  const answer = await server.app.inject({ method: 'POST', url: '/api/recognition/warm' });
  expect(answer.statusCode).toBe(204);
  expect(server.ctx.recogniser.warm).toHaveBeenCalledTimes(1);
});
