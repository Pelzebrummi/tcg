import path from 'node:path';
import { gameById } from '#games/index.ts';
import { paths } from '../config.ts';
import { openCatalogDb } from '../db/open.ts';
import { log } from '../log.ts';
import { createNet } from '../net.ts';
import { runPrices } from '../prices/job.ts';
import { runCatalog } from './catalog.ts';
import { explain, JobError } from './errors.ts';
import type { ChildMessage, ChildTask } from './messages.ts';
import type { WorkEvents, WorkResult } from './work.ts';

// Program of the child process that imports catalogues and prices. It gets one task, reports, and ends as soon as
// the server closes the connection or is gone. It may be killed at any time: every import is one transaction.

const send = (message: ChildMessage) => void process.send?.(message);

const NEWS_MS = 250;
let lastNews = 0;
const events: WorkEvents = {
  progress: (part, message) => {
    if (Date.now() - lastNews < NEWS_MS) return;
    lastNews = Date.now();
    send({ type: 'progress', part, message });
  },
  alive: () => {
    if (Date.now() - lastNews < NEWS_MS) return;
    lastNews = Date.now();
    send({ type: 'alive' });
  },
  note: (message) => send({ type: 'note', message }),
};

const perform = async ({ kind, game, dataDir, version, wanted }: ChildTask): Promise<WorkResult> => {
  const module = gameById(game);
  if (!module) throw new JobError('Dieses Spiel ist nicht bekannt.');
  const p = paths(dataDir);
  const db = openCatalogDb(p.catalogDb);
  try {
    const work = {
      db,
      catalogFile: p.catalogDb,
      module,
      net: createNet(version),
      dir: path.join(p.downloads, game),
      now: () => new Date(),
      // The child is stopped by ending its process, so nothing in here is ever cancelled.
      signal: new AbortController().signal,
      events,
    };
    return await (kind === 'catalog' ? runCatalog(work) : runPrices(work, wanted));
  } finally {
    db.close();
  }
};

process.on('disconnect', () => process.exit());
process.once('message', (task) => {
  perform(task as ChildTask).then(
    ({ message, changed }) => send({ type: 'result', ok: true, message, changed }),
    (error) => {
      log.error(`${(task as ChildTask).kind}:${(task as ChildTask).game}`, error);
      send({ type: 'result', ok: false, message: explain(error), changed: false });
    },
  );
});
