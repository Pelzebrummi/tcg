import { fork } from 'node:child_process';
import path from 'node:path';
import type { PdfTask } from './task.ts';

const CHILD = path.join(import.meta.dirname, 'child.ts');

const run = (task: PdfTask, signal: AbortSignal): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    // Without execArgv the child would inherit flags such as --watch.
    const child = fork(CHILD, {
      execArgv: [],
      serialization: 'advanced',
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    let answer: Buffer | Error | undefined;
    const stop = () => child.kill('SIGKILL');
    signal.addEventListener('abort', stop, { once: true });
    child.on('message', (message) => {
      // In watch mode Node sends messages of its own through the same channel.
      if (!Buffer.isBuffer(message) && !(message instanceof Error)) return;
      answer = message;
      child.disconnect();
    });
    child.on('error', reject);
    child.on('exit', (code, killedBy) => {
      signal.removeEventListener('abort', stop);
      if (Buffer.isBuffer(answer)) resolve(answer);
      else if (signal.aborted) reject(signal.reason);
      else reject(answer ?? new Error(`Der Prozess für das PDF ist abgestürzt (${killedBy ?? code}).`));
    });
    child.send(task, (error) => {
      if (error) stop();
    });
  });

let queue: Promise<unknown> = Promise.resolve();

/**
 * Writes a PDF in a process of its own. A large one needs several hundred megabytes for some seconds, so there is only
 * one at a time. The signal ends the work at once.
 */
export const printPdf = (task: PdfTask, signal: AbortSignal): Promise<Buffer> => {
  const result = queue.then(() => {
    signal.throwIfAborted();
    return run(task, signal);
  });
  const next = () => {};
  queue = result.then(next, next);
  return result;
};
