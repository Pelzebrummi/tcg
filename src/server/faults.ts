import { PLACE } from './place.ts';

/** What is wrong with the data folder when the file system or SQLite refuses to work with it. */
export type Fault = 'full' | 'forbidden' | 'damaged';

const CODES: Record<Fault, RegExp> = {
  // The -shm file next to a database is the first thing that finds no room on a full disk.
  full: /^(ENOSPC|SQLITE_FULL|SQLITE_IOERR_SHMSIZE)$/,
  forbidden: /^(EACCES|EPERM|EROFS|SQLITE_(PERM|CANTOPEN|READONLY.*))$/,
  // The last one is what comes from a file system that notices damage itself, for example btrfs.
  damaged: /^SQLITE_(CORRUPT.*|NOTADB|IOERR_CORRUPTFS)$/,
};

/** Null when an error has another reason. */
export const faultOf = (error: unknown): Fault | null => {
  const code = String((error as { code?: unknown } | null)?.code);
  return (Object.keys(CODES) as Fault[]).find((fault) => CODES[fault].test(code)) ?? null;
};

/** What the owner is told while the app runs. For the start see maintenance.ts. */
export const FAULT_MESSAGES: Record<Fault, string> = {
  full: 'Der Speicherplatz reicht nicht aus.',
  forbidden: 'Kartei darf im Datenordner nicht schreiben.',
  // openDatabases keeps the promise. Which of the two databases is damaged cannot be told from the error.
  damaged:
    `Die Datenbank ist beschädigt. ${PLACE.restart}, das repariert den Kartenkatalog. ` +
    'Kommt die Meldung danach wieder, ist deine Sammlung betroffen: Stelle dann eine Sicherung wieder her.',
};
