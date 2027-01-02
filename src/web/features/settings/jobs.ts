import type { JobState, Status } from '#shared/api.ts';
import { dayOf } from '#shared/days.ts';
import type { GameMeta } from '#shared/game.ts';
import { dayWord } from './when.ts';

export interface Job {
  id: string;
  /** Name of the line on its card. */
  title: string;
  /** The same with everything one needs to know without the card around it. */
  fullTitle: string;
  /** What it does and when. */
  about: string;
  /** What it has achieved so far, for example the day of the prices. */
  result: string;
  /** Null when it has never run. */
  state: JobState | null;
  /** What is wrong, in German. */
  problem: string | null;
}

const percent = new Intl.NumberFormat('de-DE', { style: 'percent' });

/** What stands at the end of the line: progress while it runs, otherwise the result. */
export const shortState = ({ state, result }: Job): string => {
  if (state?.state === 'waiting') return 'wartet';
  if (state?.state !== 'running') return result;
  return state.progress === null ? 'läuft' : percent.format(state.progress);
};

const RECOGNITION: Record<Status['recognition']['state'], string> = {
  missing: 'fehlt noch',
  downloading: 'wird geladen',
  ready: 'bereit',
  failed: 'gestört',
};

/** The jobs of the server in the order of the cards they stand on. */
export const jobsOf = ({ jobs, games, recognition, backupDay }: Status, metas: readonly GameMeta[]) => {
  const describe = (id: string, words: Omit<Job, 'id' | 'state' | 'problem'>, problem: string | null = null): Job => {
    const state = jobs.find((job) => job.id === id) ?? null;
    return { id, ...words, state, problem: state?.state === 'failed' ? state.message : problem };
  };
  const lastPictures = jobs.find(({ id, state }) => id === 'fingerprints' && state === 'done')?.finishedAt;
  return {
    games: games.map((game) => {
      const name = metas.find(({ id }) => id === game.id)?.name ?? game.id;
      return {
        ...game,
        name,
        jobs: [
          describe(`catalog:${game.id}`, {
            title: 'Katalog',
            fullTitle: `Katalog für ${name}`,
            about: 'Bringt neue Sets, Karten und Produkte. Kartei sieht jede Woche von selbst nach, ob es welche gibt.',
            result: game.catalogDay ? dayWord(game.catalogDay) : 'noch keiner',
          }),
          describe(`prices:${game.id}`, {
            title: 'Preise',
            fullTitle: `Preise für ${name}`,
            about:
              'Holt die Preise des Tages und hält den Wert der Sammlung fest. Das geschieht jede Nacht von selbst.',
            result: game.priceDay ? dayWord(game.priceDay) : 'noch keine',
          }),
        ],
      };
    }),
    recognition: [
      describe(
        'assets',
        {
          title: 'Modell',
          fullTitle: 'Modell der Kartenerkennung',
          about:
            'Damit erkennt dein Server Karten auf Fotos. Es wird einmal geladen, und nach einem Update von Kartei, wenn es ein besseres gibt.',
          result: RECOGNITION[recognition.state],
        },
        recognition.state === 'failed' ? recognition.message : null,
      ),
      describe('fingerprints', {
        title: 'Neue Kartenbilder',
        fullTitle: 'Neue Kartenbilder',
        about:
          'Merkt sich die Bilder neuer Karten, damit die Kamera auch sie erkennt. Das geschieht jeden Tag von selbst. Sehr viele Bilder verteilen sich auf mehrere Tage.',
        // One run reads only part of them, so being done does not mean that there are no more.
        result: lastPictures ? dayWord(dayOf(new Date(lastPictures))) : 'unvollständig',
      }),
    ],
    backup: describe('backup', {
      title: 'Letzte Sicherung',
      fullTitle: 'Sicherung',
      about:
        'Legt jede Nacht eine geprüfte Kopie deiner Daten in den Ordner „backups“ und behält die letzten 14. Eigene Fotos sind nicht dabei, dafür musst du den ganzen Datenordner sichern.',
      result: backupDay ? dayWord(backupDay) : 'noch keine',
    }),
  };
};
