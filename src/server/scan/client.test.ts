import { ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type Paths, paths } from '../config.ts';
import { createRecogniser } from './client.ts';
import { MODEL_FILES } from './engine/files.ts';
import type { Recogniser } from './types.ts';

let dir: string;
let p: Paths;
let child: string;
let recogniser: Recogniser;

/**
 * Stands in for the real child. The name of the photo says what happens; every start and request is written to a log.
 */
const FAKE = `
import { appendFileSync, existsSync } from 'node:fs';
const { models } = JSON.parse(process.argv[2]);
const log = (line) => appendFileSync(models + '/log.txt', line + '\\n');
log('start');
if (existsSync(models + '/broken')) { process.send({ type: 'failed', message: 'model is damaged' }); process.exit(1); }
let busy = false;
process.on('message', async (request) => {
  if (busy) log('OVERLAP');
  busy = true;
  const name = request.file;
  log(request.type + ' ' + name);
  if (name === 'crash') process.exit(3);
  if (name === 'slow') await new Promise((resolve) => setTimeout(resolve, 300));
  if (name === 'forever') return;
  busy = false;
  if (name === 'damaged') return process.send({ type: 'refused', id: request.id, message: 'Das Foto lässt sich nicht öffnen.' });
  if (name === 'bug') return process.send({ type: 'error', id: request.id, message: 'x is undefined' });
  const value = request.type === 'fingerprint'
    ? new Int8Array(512).fill(7)
    : { certainty: 'none', lang: request.preferredLang.pokemon, candidates: [] };
  process.send({ type: 'answer', id: request.id, value });
});
process.on('disconnect', () => process.exit(0));
process.send({ type: 'ready' });
`;

const installModels = () => {
  mkdirSync(p.models, { recursive: true });
  for (const name of MODEL_FILES) writeFileSync(path.join(p.models, name), '');
};
const log = () => {
  const file = path.join(p.models, 'log.txt');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : [];
};
const create = (more: { idleMs?: number; limitMs?: number } = {}) => createRecogniser(p, { child, ...more });
/** Node has to start within this time as well, and on a busy computer that alone takes half a second. */
const PATIENCE = { limitMs: 2000 };

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-client-'));
  p = paths(dir);
  child = path.join(dir, 'fake.mjs');
  writeFileSync(child, FAKE);
  installModels();
  recogniser = create();
});
afterEach(async () => {
  await recogniser.stop();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

test('starts on demand, answers in order and one at a time', async () => {
  expect(log()).toEqual([]);
  const answers = await Promise.all([
    recogniser.recognise('slow', { pokemon: 'de' }),
    recogniser.fingerprint('picture'),
    recogniser.recognise('b', { pokemon: 'ja' }),
  ]);
  expect(answers[0].lang).toBe('de');
  expect(answers[1]).toEqual(new Int8Array(512).fill(7));
  expect(answers[2].lang).toBe('ja');
  expect(log()).toEqual(['start', 'recognise slow', 'fingerprint picture', 'recognise b']);
  expect(recogniser.state()).toEqual({ state: 'ready', progress: null, message: null });
});

test('warm starts the process before the first photo', async () => {
  recogniser.warm();
  recogniser.warm();
  await expect.poll(log).toEqual(['start']);
  await recogniser.recognise('a', {});
  expect(log()).toEqual(['start', 'recognise a']);
});

test('a crash fails only the request that was running', async () => {
  const running = recogniser.recognise('crash', {});
  const waiting = recogniser.recognise('a', { pokemon: 'de' });
  await expect(running).rejects.toThrow('Die Kartenerkennung ist abgestürzt.');
  expect((await waiting).lang).toBe('de');
  expect(log()).toEqual(['start', 'recognise crash', 'start', 'recognise a']);
});

test('passes on what is wrong with a photo and hides internal errors', async () => {
  await expect(recogniser.recognise('damaged', {})).rejects.toMatchObject({
    status: 400,
    message: 'Das Foto lässt sich nicht öffnen.',
  });
  await expect(recogniser.recognise('bug', {})).rejects.toMatchObject({
    status: 500,
    message: 'Die Karte konnte nicht erkannt werden.',
  });
  expect(log()).toEqual(['start', 'recognise damaged', 'recognise bug']);
});

test('a request that never ends is given up, the next one works', async () => {
  recogniser = create(PATIENCE);
  await expect(recogniser.recognise('forever', {})).rejects.toThrow('dauert zu lange');
  expect((await recogniser.recognise('a', { pokemon: 'de' })).lang).toBe('de');
});

test('says in German when the models are missing or damaged, and recovers', async () => {
  rmSync(path.join(p.models, 'gallery.bin'));
  expect(recogniser.state().state).toBe('missing');
  recogniser.warm();
  await expect(recogniser.recognise('a', {})).rejects.toMatchObject({
    status: 503,
    message: 'Die Kartenerkennung ist noch nicht heruntergeladen.',
  });
  expect(log()).toEqual([]);

  installModels();
  writeFileSync(path.join(p.models, 'broken'), '');
  await expect(recogniser.recognise('a', {})).rejects.toThrow('Die Kartenerkennung konnte nicht starten.');
  expect(recogniser.state()).toMatchObject({
    state: 'failed',
    message: expect.stringContaining('Die Kartenerkennung konnte nicht starten.'),
  });

  rmSync(path.join(p.models, 'broken'));
  await recogniser.reload();
  expect(recogniser.state().state).toBe('ready');
  await recogniser.recognise('a', {});
});

test('a process that ends while idle is replaced', async () => {
  await recogniser.recognise('a', {});
  writeFileSync(
    child,
    FAKE.replace("process.send({ type: 'ready' });", "process.send({ type: 'ready' }, () => process.exit(4));"),
  );
  await recogniser.reload();
  recogniser.warm();
  await expect.poll(log).toEqual(['start', 'recognise a', 'start']);
  await sleep(300);
  writeFileSync(child, FAKE);
  expect((await recogniser.recognise('b', { pokemon: 'de' })).lang).toBe('de');
});

test('stops after a while without work and starts again', async () => {
  recogniser = create({ idleMs: 150 });
  await recogniser.recognise('a', {});
  await sleep(500);
  await recogniser.recognise('b', {});
  expect(log()).toEqual(['start', 'recognise a', 'start', 'recognise b']);
});

test('reload waits for the running photo and then uses the new files', async () => {
  const running = recogniser.recognise('slow', { pokemon: 'de' });
  const reloaded = recogniser.reload();
  const after = recogniser.recognise('b', {});
  expect((await running).lang).toBe('de');
  await reloaded;
  await after;
  expect(log()).toEqual(['start', 'recognise slow', 'start', 'recognise b']);
});

test('stop is quick and refuses everything that is open or comes later', async () => {
  const running = recogniser.recognise('forever', {});
  const waiting = recogniser.recognise('a', {});
  const refused = Promise.all([
    expect(running).rejects.toThrow('Kartei wird gerade beendet.'),
    expect(waiting).rejects.toThrow('Kartei wird gerade beendet.'),
  ]);
  await expect.poll(log).toContain('recognise forever');
  const from = performance.now();
  await recogniser.stop();
  expect(performance.now() - from).toBeLessThan(2000);
  await refused;
  await expect(recogniser.recognise('b', {})).rejects.toThrow('Kartei wird gerade beendet.');
  recogniser.warm();
  await recogniser.reload();
  await recogniser.stop();
  expect(log().filter((line) => line === 'start')).toHaveLength(1);
});

test('a process that cannot be killed blocks neither the next photo nor the end', async () => {
  // Seen on Windows: the killed process hangs in the system and never reports its end.
  const kill = vi.spyOn(ChildProcess.prototype, 'kill').mockReturnValue(true);
  try {
    recogniser = create(PATIENCE);
    await expect(recogniser.recognise('forever', {})).rejects.toThrow('dauert zu lange');
    expect((await recogniser.recognise('a', { pokemon: 'de' })).lang).toBe('de');
    const from = performance.now();
    await recogniser.stop();
    expect(performance.now() - from).toBeLessThan(3000);
  } finally {
    kill.mockRestore();
  }
});
