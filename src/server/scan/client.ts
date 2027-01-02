import { type ChildProcess, fork } from 'node:child_process';
import { rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Paths } from '../config.ts';
import { badRequest, HttpError } from '../http.ts';
import { log } from '../log.ts';
import { PLACE } from '../place.ts';
import { manifestIn, modelsPresent } from './engine/files.ts';
import type { Reply, Request, Setup } from './engine/protocol.ts';
import type { Recogniser, Recognition } from './types.ts';

const unavailable = (message: string) => new HttpError(503, 'recognition-unavailable', message);
const failed = (message: string) => new HttpError(500, 'recognition-failed', message);
/** On Windows a killed process sometimes hangs in the system and never reports its end. */
const DYING_MS = 1000;
const NO_START = `Die Kartenerkennung konnte nicht starten. Hilft ein zweiter Versuch nicht, ${PLACE.again}.`;

/** More than four threads hardly help, and the server needs a core for itself. */
const threads = Math.min(4, Math.max(2, os.availableParallelism()));

type Task = Request extends infer R ? (R extends Request ? Omit<R, 'id'> : never) : never;

interface Options {
  /** Program of the recognition process. */
  child?: string;
  /** The models take several hundred megabytes, so the process ends when nobody scans. */
  idleMs?: number;
  /** A request that takes longer hangs. */
  limitMs?: number;
}

export const createRecogniser = (
  { models, catalogDb }: Pick<Paths, 'models' | 'catalogDb'>,
  { child = path.join(import.meta.dirname, 'child.ts'), idleMs = 10 * 60_000, limitMs = 2 * 60_000 }: Options = {},
): Recogniser => {
  let running: ChildProcess | null = null;
  let failure: string | null = null;
  let stopped = false;
  let lastId = 0;
  let idle: NodeJS.Timeout | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  /** Everything that touches the process happens one after the other. */
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const result = queue.then(async () => {
      clearTimeout(idle);
      try {
        return await work();
      } finally {
        idle = setTimeout(end, idleMs).unref();
      }
    });
    queue = result.catch(() => {});
    return result;
  };

  const end = async (): Promise<void> => {
    clearTimeout(idle);
    const process = running;
    running = null;
    // Without a pid it never started, and then there is no exit to wait for.
    if (process?.pid === undefined || process.exitCode !== null || process.signalCode !== null) return;
    const gone = new Promise((resolve) => process.once('exit', resolve));
    // It only reads, so nothing can get lost.
    process.kill('SIGKILL');
    await Promise.race([gone, sleep(DYING_MS, undefined, { ref: false })]);
    // Fails the request that still waits for this process.
    if (process.connected) process.disconnect();
  };

  /** Sends nothing or a request to the process and waits for the reply that belongs to it. */
  const reply = (process: ChildProcess, request: Request | null): Promise<Reply> =>
    new Promise((resolve, reject) => {
      const finish = (done: () => void) => {
        clearTimeout(limit);
        process.off('message', onMessage).off('exit', onExit).off('disconnect', onExit).off('error', onExit);
        done();
      };
      // In watch mode Node sends messages of its own through the same channel.
      const onMessage = (message: Reply) => {
        const mine = request ? 'id' in message && message.id === request.id : message.type === 'ready';
        if (mine || message.type === 'failed') finish(() => resolve(message));
      };
      const onExit = () =>
        finish(() => reject(failed('Die Kartenerkennung ist abgestürzt. Bitte noch einmal versuchen.')));
      const limit = setTimeout(
        () => finish(() => reject(failed('Die Kartenerkennung dauert zu lange. Bitte noch einmal versuchen.'))),
        limitMs,
      );
      process.on('message', onMessage).on('exit', onExit).on('disconnect', onExit).on('error', onExit);
      if (request) process.send(request, (error) => error && onExit());
    });

  const start = async (): Promise<ChildProcess> => {
    if (stopped) throw unavailable('Kartei wird gerade beendet.');
    if (!modelsPresent(models)) throw unavailable('Die Kartenerkennung ist noch nicht heruntergeladen.');
    if (running) return running;
    const setup: Setup = { models, catalogDb, threads };
    const process = fork(child, [JSON.stringify(setup)], { execArgv: [], serialization: 'advanced' });
    running = process;
    const over = () => {
      if (running === process) running = null;
    };
    process.on('exit', over).on('disconnect', over);
    // An error event nobody listens to would end the whole server.
    process.on('error', (error) => log.warn('Kartenerkennung', error));
    const answer = await reply(process, null).catch((error: Error) => ({ type: 'failed', message: error.message }));
    if (answer.type === 'failed') {
      await end();
      if (stopped) throw unavailable('Kartei wird gerade beendet.');
      failure = NO_START;
      log.error('Die Kartenerkennung konnte nicht starten', 'message' in answer ? answer.message : undefined);
      // One of the files may be damaged. Without the list the next download compares all of them with the release.
      rmSync(manifestIn(models), { force: true });
      throw unavailable(NO_START);
    }
    failure = null;
    return process;
  };

  const ask = (task: Task): Promise<Recognition | Int8Array> =>
    inTurn(async () => {
      const process = await start();
      const request = { ...task, id: ++lastId } as Request;
      const answer = await reply(process, request).catch(async (error: Error) => {
        await end();
        if (stopped) throw unavailable('Kartei wird gerade beendet.');
        log.error(`Kartenerkennung, ${path.basename(task.file)}`, error.message);
        throw error;
      });
      if (answer.type === 'answer') return answer.value;
      if (answer.type === 'refused') throw badRequest(answer.message);
      log.error(`Kartenerkennung, ${path.basename(task.file)}`, 'message' in answer ? answer.message : undefined);
      throw failed('Die Karte konnte nicht erkannt werden.');
    });

  return {
    state: () => ({
      state: failure ? 'failed' : modelsPresent(models) ? 'ready' : 'missing',
      progress: null,
      message: failure,
    }),
    warm: () => {
      if (!stopped && !failure && modelsPresent(models)) inTurn(start).catch(() => {});
    },
    recognise: (file, preferredLang) => ask({ type: 'recognise', file, preferredLang }) as Promise<Recognition>,
    fingerprint: (file) => ask({ type: 'fingerprint', file }) as Promise<Int8Array>,
    reload: () =>
      inTurn(async () => {
        failure = null;
        await end();
      }),
    stop: async () => {
      stopped = true;
      await end();
      await queue;
      clearTimeout(idle);
    },
  };
};
