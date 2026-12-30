import { existsSync, readFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import path from 'node:path';
import type { Status } from '#shared/api.ts';

const LOW_BYTES = 2e9;

interface Mount {
  target: string;
  /** Type of the file system. */
  type: string;
}

/** Where a folder is mounted according to the text of /proc/mounts, null when unknown. */
export const mountOf = (mounts: string, folder: string): Mount | null => {
  let best: Mount | null = null;
  for (const line of mounts.split('\n')) {
    const [, written, type] = line.split(' ');
    if (!written || !type) continue;
    // Spaces and the like are written as octal numbers.
    const target = written.replace(/\\(\d{3})/g, (_, octal) => String.fromCharCode(Number.parseInt(octal, 8)));
    const inside = target === '/' || folder === target || folder.startsWith(`${target}/`);
    // Of several mounts on the same place the last one counts.
    if (inside && target.length >= (best?.target.length ?? 0)) best = { target, type };
  }
  return best;
};

export const spaceWarning = (freeBytes: number): string | null =>
  freeBytes < LOW_BYTES
    ? `Im Datenordner sind nur noch ${(freeBytes / 1e9).toLocaleString('de-DE', { maximumFractionDigits: 1 })} GB frei.`
    : null;

const readMounts = (): string => {
  try {
    return readFileSync('/proc/mounts', 'latin1');
  } catch {
    return '';
  }
};

/**
 * Why the whole collection will be lost, null when its folder outlives updates and restarts. Unraid runs from memory,
 * and a path it does not find is created there without a word, for example below a pool that has another name.
 */
export const dangerOf = (mounts: string, folder: string, isContainer: boolean): string | null => {
  const mount = isContainer ? mountOf(mounts, folder) : null;
  if (mount?.target === '/')
    return `Beim nächsten Update ist alles weg: Sammlung, Fotos und Sicherungen. Der Datenordner ${folder} gehört zum Container und nicht zum Server. Kopiere ihn, bevor du an den Einstellungen des Containers etwas änderst. Wie das geht, steht in der Installationsanleitung unter „Der Datenordner“.`;
  return mount && /^(rootfs|tmpfs|ramfs|overlay)$/.test(mount.type)
    ? `Beim nächsten Neustart des Servers ist alles weg: Sammlung, Fotos und Sicherungen. Der Datenordner liegt im Arbeitsspeicher, vermutlich weil es den Pool nicht gibt, der bei ${folder} eingetragen ist. Kopiere den Ordner vorher auf ein Laufwerk. Wie das geht, steht in der Installationsanleitung unter „Der Datenordner“.`
    : null;
};

/** What is wrong with a place on the drives of the server. */
export const placeWarning = (mounts: string, folder: string): string | null =>
  mountOf(mounts, folder)?.type === 'fuse.shfs'
    ? 'Der Datenordner liegt auf /mnt/user. Dort kann die Datenbank Schaden nehmen. Er gehört direkt auf den Pool, oder die Freigabe appdata braucht exklusiven Zugriff. Wie beides geht, steht in der Installationsanleitung unter „Der Datenordner“. Rate den Pfad nicht, denn einen falschen legt Unraid ohne Meldung im Arbeitsspeicher an.'
    : null;

/** What is wrong with the place where the data lies. */
export const checkStorage = async (dataDir: string): Promise<Pick<Status, 'danger' | 'warnings'>> => {
  const mounts = readMounts();
  const folder = path.resolve(dataDir);
  const space = await statfs(dataDir).then(
    ({ bavail, bsize }) => spaceWarning(bavail * bsize),
    () => null,
  );
  return {
    danger: dangerOf(mounts, folder, existsSync('/.dockerenv')),
    warnings: [space, placeWarning(mounts, folder)].filter((warning) => warning !== null),
  };
};
