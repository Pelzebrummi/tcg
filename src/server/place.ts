import path from 'node:path';

/** Where the server runs. The launcher of the Windows program sets the variable, see desktop/launcher/Server.cs. */
export const IS_DESKTOP = process.env.KARTEI_DESKTOP === '1';

interface Place {
  stop: string;
  start: string;
  seeLog: string;
  /** What to do when the data folder cannot be used. */
  checkFolder: string;
  /** After an update that did not work. */
  corrected: string;
  /** The steps of a restore in the guide, null when they are not in there. */
  guide: string | null;
  again: string;
  /** In the middle of a sentence. */
  restart: string;
  dataFolder: (dataDir: string) => string;
}

const CONTAINER: Place = {
  stop: 'Stoppe den Container.',
  start: 'Starte den Container.',
  seeLog: 'Der genaue Grund steht im Protokoll des Containers.',
  checkFolder: 'Prüfe in den Einstellungen des Containers den Pfad bei /config und lass PUID und PGID auf 99 und 100.',
  corrected: 'Sobald Watchtower eine korrigierte Version installiert hat, startet Kartei von selbst wieder.',
  guide: 'Als Befehle stehen diese Schritte in der Installationsanleitung unter „Wiederherstellen“.',
  again: 'starte den Container neu',
  restart: 'Starte den Container neu',
  dataFolder: () => 'im Datenordner',
};

const DESKTOP: Place = {
  stop: 'Schließe Kartei.',
  start: 'Öffne Kartei wieder.',
  seeLog: `Der genaue Grund steht in der Datei ${process.env.KARTEI_LOG ?? 'protokoll.txt'}.`,
  checkFolder: 'Prüfe, ob dein Windows-Konto in den Datenordner schreiben darf.',
  corrected: 'Öffne Kartei später noch einmal. Eine korrigierte Version installiert sich dann von selbst.',
  guide: null,
  again: 'schließe Kartei und öffne es wieder',
  restart: 'Schließe Kartei und öffne es wieder',
  dataFolder: (dataDir) => `im Ordner ${path.resolve(dataDir)}`,
};

/** How messages name what the owner has to handle. */
export const PLACE = IS_DESKTOP ? DESKTOP : CONTAINER;
