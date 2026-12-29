import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import path from 'node:path';
import { formatCount } from '#shared/counts.ts';
import type { AppContext } from '../context.ts';
import { JobError } from '../jobs/errors.ts';
import { type Net, sha256Of } from '../net.ts';
import type { Manifest } from './engine/files.ts';
import type { Report } from './jobs.ts';

type ModelFile = Manifest['files'][number];

/** Stays free for the databases. */
const RESERVE = 200e6;

const manifestIn = (dir: string): string => path.join(dir, 'manifest.json');

const readManifest = (dir: string): Manifest | null => {
  try {
    return JSON.parse(readFileSync(manifestIn(dir), 'utf8')) as Manifest;
  } catch {
    return null;
  }
};

/** Zero when the file does not exist. */
const sizeOf = (file: string): number => statSync(file, { throwIfNoEntry: false })?.size ?? 0;

const megabytes = (bytes: number): string => formatCount(Math.round(bytes / 1e6));

/** Files the folder does not have in this version. The manifest spares reading all of them at every start. */
const missingFiles = async (dir: string, files: readonly ModelFile[], signal: AbortSignal): Promise<ModelFile[]> => {
  const checksums = new Map(readManifest(dir)?.files.map(({ name, sha256 }) => [name, sha256]));
  const missing: ModelFile[] = [];
  for (const file of files) {
    signal.throwIfAborted();
    const place = path.join(dir, file.name);
    const same = sizeOf(place) === file.size && (checksums.get(file.name) ?? (await sha256Of(place))) === file.sha256;
    if (!same) missing.push(file);
  }
  return missing;
};

const checkSpace = async (dir: string, needed: number): Promise<void> => {
  const { bavail, bsize } = await statfs(dir);
  if (bavail * bsize >= needed) return;
  throw new JobError(
    `Für die Kartenerkennung reicht der Speicherplatz nicht. Gebraucht werden ${megabytes(needed)} MB, frei sind ${megabytes(bavail * bsize)} MB.`,
  );
};

/** Downloads a file and checks it. One that arrived damaged gets a second try. */
const fetchFile = async (
  net: Net,
  url: string,
  sha256: string,
  place: string,
  options: { signal: AbortSignal; onProgress: (received: number) => void },
): Promise<void> => {
  for (let attempt = 1; ; attempt++) {
    // An earlier run may have been stopped after this file was complete.
    if (!existsSync(place)) await net.download(url, place, options);
    if ((await sha256Of(place)) === sha256) return;
    rmSync(place, { force: true });
    if (attempt === 2) {
      const name = url.split('/').at(-1);
      throw new JobError(`Die Datei ${name} kam zweimal beschädigt an. Kartei versucht es später noch einmal.`);
    }
  }
};

/**
 * Brings the files of a release into the models folder. They are collected in a folder of their own, so that an
 * older set keeps working until all of the new one is there.
 */
export const installRelease = async (
  { net, paths: { models } }: Pick<AppContext, 'net' | 'paths'>,
  address: string,
  release: Manifest,
  report: Report,
  signal: AbortSignal,
): Promise<string> => {
  const missing = await missingFiles(models, release.files, signal);
  const total = missing.reduce((sum, { size }) => sum + size, 0);
  if (missing.length > 0) {
    // Below models, because the download cache may lie on another volume, and then renaming would mean copying.
    const folder = path.join(models, 'download');
    mkdirSync(folder, { recursive: true });
    // With the checksum in the name, a part is never continued with the file of another release.
    const placeOf = ({ name, sha256 }: ModelFile) => path.join(folder, `${sha256.slice(0, 8)}-${name}`);
    const there = missing.reduce((sum, file) => sum + sizeOf(placeOf(file)) + sizeOf(`${placeOf(file)}.part`), 0);
    await checkSpace(models, total - there + RESERVE);

    let done = 0;
    const show = (bytes: number) =>
      report(Math.min(1, bytes / total), `${megabytes(bytes)} von ${megabytes(total)} MB geladen`);
    for (const file of missing) {
      show(done);
      const onProgress = (received: number) => show(done + received);
      await fetchFile(net, address + file.name, file.sha256, placeOf(file), { signal, onProgress });
      done += file.size;
    }
    show(done);
    signal.throwIfAborted();
    // If the server is killed between these lines, the next start finds no manifest and checks every file.
    rmSync(manifestIn(models), { force: true });
    for (const file of missing) renameSync(placeOf(file), path.join(models, file.name));
    rmSync(folder, { recursive: true, force: true });
  }
  if (!existsSync(manifestIn(models))) writeFileSync(manifestIn(models), JSON.stringify(release, null, 2));
  return missing.length > 0 ? `${megabytes(total)} MB geladen.` : 'Die Kartenerkennung ist aktuell.';
};
