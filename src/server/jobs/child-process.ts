import { fork } from 'node:child_process';
import { JobError } from './errors.ts';
import type { ChildMessage, ChildTask } from './messages.ts';
import type { WorkEvents, WorkResult } from './work.ts';

/** Runs a task in a process of its own and settles once that process has ended. */
export const runInChild = (
  file: string,
  task: ChildTask,
  events: WorkEvents,
  signal: AbortSignal,
): Promise<WorkResult> =>
  new Promise((resolve, reject) => {
    // Without execArgv the child would inherit flags such as --watch.
    const child = fork(file, { execArgv: [], stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    let result: Extract<ChildMessage, { type: 'result' }> | null = null;
    signal.addEventListener('abort', () => child.kill('SIGKILL'), { once: true });
    child.on('message', (message: ChildMessage) => {
      if (message.type === 'progress') events.progress(message.part, message.message);
      else if (message.type === 'note') events.note(message.message);
      else if (message.type === 'alive') events.alive();
      else if (message.type === 'result') {
        result = message;
        if (child.connected) child.disconnect();
      }
    });
    child.on('error', reject);
    child.on('exit', () => {
      if (result?.ok) resolve(result);
      else reject(new JobError(result?.message ?? 'Die Aufgabe wurde unerwartet beendet.'));
    });
    child.send(task, (error) => {
      if (error) child.kill('SIGKILL');
    });
  });
