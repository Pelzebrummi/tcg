import Fastify, { type FastifyInstance } from 'fastify';
import { MigrationError } from './db/open.ts';
import { faultOf } from './faults.ts';
import { log } from './log.ts';

interface Trouble {
  reason: string;
  /** What the owner can do, in paragraphs. They promise that the app comes back by itself only where that is true. */
  advice: string[];
  /** The reason can go away while the process waits. */
  passes: boolean;
}

const AGAIN = 'Kartei versucht es jede Minute noch einmal und startet von selbst, sobald es klappt.';
const UNCHANGED = 'Deine Sammlung ist unverändert.';
const SEE_LOG = 'Der genaue Grund steht im Protokoll des Containers.';
const restore = (prefix: string): string[] => [
  'Stoppe den Container.',
  'Benenne im Datenordner app.db um in app-alt.db und lösche app.db-wal und app.db-shm.',
  `Kopiere aus dem Ordner backups die neueste Datei, deren Name mit ${prefix} beginnt, als app.db in den Datenordner.`,
  'Starte den Container.',
];

/** Why the app does not start. */
const troubleOf = (error: unknown): Trouble => {
  const problem = error instanceof MigrationError ? error.reason : null;
  const fault = faultOf(error instanceof MigrationError ? error.cause : error);
  if (problem === 'newer') {
    return {
      reason: 'Die Datenbank stammt von einer neueren Version von Kartei.',
      advice: [
        `${UNCHANGED} Installiere wieder die neueste Version, sie heißt latest.`,
        'Willst du bei der älteren bleiben, stelle die Sicherung von vor dem Update wieder her. Was du seitdem ' +
          'eingetragen hast, fehlt dann.',
        ...restore('vor-update-'),
      ],
      passes: false,
    };
  }
  if (fault === 'full') {
    return {
      reason: 'Auf dem Laufwerk mit dem Datenordner ist zu wenig Platz.',
      advice: [UNCHANGED, `Schaffe dort Platz. ${AGAIN}`],
      passes: true,
    };
  }
  if (fault === 'forbidden') {
    return {
      reason: 'Kartei darf im Datenordner nicht lesen oder schreiben.',
      advice: [
        'Prüfe in den Einstellungen des Containers den Pfad bei /config und lass PUID und PGID auf 99 und 100.',
        AGAIN,
      ],
      passes: true,
    };
  }
  // A damaged catalogue has been replaced already, so this is app.db.
  if (fault === 'damaged') {
    return {
      reason: 'Die Datenbank mit deiner Sammlung ist beschädigt.',
      advice: ['Stelle die letzte Sicherung wieder her:', ...restore('kartei-')],
      passes: false,
    };
  }
  if (problem === 'failed') {
    return {
      reason: 'Das Update konnte die Datenbank nicht auf den neuen Stand bringen.',
      advice: [
        `${UNCHANGED} Sobald Watchtower eine korrigierte Version installiert hat, startet Kartei von selbst wieder.`,
        `Willst du nicht warten, installiere die vorige Version. ${SEE_LOG}`,
      ],
      passes: false,
    };
  }
  return { reason: 'Kartei konnte nicht starten.', advice: [SEE_LOG, AGAIN], passes: true };
};

const createPage = (trouble: () => Trouble, version: string): FastifyInstance => {
  const app = Fastify({ forceCloseConnections: true });
  // Before the body is looked at. Otherwise a photo would be refused for its type, and the phone would give it up.
  app.addHook('onRequest', async (request, reply) => {
    const { reason, advice } = trouble();
    const texts = [reason, ...advice];
    reply.code(503).header('retry-after', '60').header('cache-control', 'no-store');
    if (request.url.startsWith('/api/')) return reply.send({ code: 'maintenance', message: texts.join(' ') });
    return reply
      .type('text/html; charset=utf-8')
      .send(`<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="60"><title>Kartei</title>
<style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;margin:0;min-height:100dvh;display:grid;place-content:center;padding:24px;box-sizing:border-box}main{max-width:34rem}</style>
<main><h1>Kartei macht eine Pause</h1>${[...texts, `Version ${version}`].map((text) => `<p>${text}</p>`).join('')}</main></html>`);
  });
  return app;
};

/**
 * Opens the app. While that fails, every request gets an explanation. The process has to stay alive for that:
 * Watchtower does not touch a container in a restart loop, so a corrected version would never arrive.
 */
export const openOrExplain = async <T>(
  open: () => Promise<T>,
  version: string,
  show: (page: FastifyInstance) => Promise<unknown>,
): Promise<T> => {
  let trouble: Trouble | undefined;
  let page: FastifyInstance | undefined;
  for (;;) {
    let opened: T;
    try {
      opened = await open();
    } catch (error) {
      const next = troubleOf(error);
      if (next.reason !== trouble?.reason) log.error('Kartei zeigt eine Wartungsseite', error);
      trouble = next;
      if (!page) {
        page = createPage(() => trouble!, version);
        await show(page);
      }
      await new Promise((resolve) => {
        if (next.passes) setTimeout(resolve, 60_000);
      });
      continue;
    }
    await page?.close();
    return opened;
  }
};
