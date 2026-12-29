import { readFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import path from 'node:path';

const LOW_BYTES = 2e9;

/** File system type of a folder according to the text of /proc/mounts, null when unknown. */
export const mountType = (mounts: string, folder: string): string | null => {
  let best: { target: string; type: string } | null = null;
  for (const line of mounts.split('\n')) {
    const [, written, type] = line.split(' ');
    if (!written || !type) continue;
    // Spaces and the like are written as octal numbers.
    const target = written.replace(/\\(\d{3})/g, (_, octal) => String.fromCharCode(Number.parseInt(octal, 8)));
    const inside = target === '/' || folder === target || folder.startsWith(`${target}/`);
    // Of several mounts on the same place the last one counts.
    if (inside && target.length >= (best?.target.length ?? 0)) best = { target, type };
  }
  return best?.type ?? null;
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

/** German warnings about the place where the data lies. */
export const storageWarnings = async (dataDir: string): Promise<string[]> => {
  const warnings: string[] = [];
  const space = await statfs(dataDir).then(
    ({ bavail, bsize }) => spaceWarning(bavail * bsize),
    () => null,
  );
  if (space) warnings.push(space);
  if (mountType(readMounts(), path.resolve(dataDir)) === 'fuse.shfs') {
    warnings.push(
      'Der Datenordner liegt auf /mnt/user. Dort kann die Datenbank Schaden nehmen. Trage in Unraid bei /config einen Pfad unter /mnt/cache/appdata ein, oder stelle die Freigabe appdata auf exklusiven Zugriff um.',
    );
  }
  return warnings;
};
