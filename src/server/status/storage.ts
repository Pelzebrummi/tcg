import { existsSync, readFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import path from 'node:path';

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

/** What is dangerous about the place of the data folder. */
export const placeWarning = (mounts: string, folder: string, isContainer: boolean): string | null => {
  const mount = mountOf(mounts, folder);
  if (isContainer && mount?.target === '/')
    return `Der Datenordner ${folder} gehört zum Container und nicht zum Server. Beim nächsten Update ist deine Sammlung weg. Trage in den Einstellungen des Containers bei ${folder} einen Ordner des Servers ein.`;
  return mount?.type === 'fuse.shfs'
    ? 'Der Datenordner liegt auf /mnt/user. Dort kann die Datenbank Schaden nehmen. Trage in Unraid bei /config einen Pfad unter /mnt/cache/appdata ein, oder stelle die Freigabe appdata auf exklusiven Zugriff um.'
    : null;
};

/** German warnings about the place where the data lies. */
export const storageWarnings = async (dataDir: string): Promise<string[]> => {
  const warnings: string[] = [];
  const space = await statfs(dataDir).then(
    ({ bavail, bsize }) => spaceWarning(bavail * bsize),
    () => null,
  );
  if (space) warnings.push(space);
  const place = placeWarning(readMounts(), path.resolve(dataDir), existsSync('/.dockerenv'));
  if (place) warnings.push(place);
  return warnings;
};
