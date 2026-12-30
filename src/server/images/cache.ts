import { randomBytes } from 'node:crypto';
import { mkdir, open, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ImageWidth } from '#games/types.ts';
import type { AppContext } from '../context.ts';
import { IMAGE_NAME } from '../db/catalog-writer.ts';
import { badRequest, HttpError, notFound } from '../http.ts';
import { log } from '../log.ts';
import { SourceError } from '../net.ts';
import { createLimit } from './limit.ts';
import { imageType } from './type.ts';

export interface CachedImage {
  file: string;
  /** For example image/avif. */
  type: string;
}

type Context = Pick<AppContext, 'games' | 'net' | 'paths'>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Card pictures have 20 to 300 KB. Anything far beyond is not one. */
const MAX_BYTES = 10 * 1024 * 1024;
/**
 * A browser has six connections to Kartei, and while pictures keep them busy nothing else loads. So a source may
 * be silent for a moment only, and one that does not answer is left alone for a while instead of asked again.
 */
const SILENCE_MS = 5000;
const MAX_MS = 15_000;
const PAUSE_MS = 60_000;
/**
 * The pictures at TCGplayer answer with 403 where there is none. Because other sources may use that to turn somebody
 * away for a while, a picture does not count as missing for longer than an hour.
 */
const MISSING = [403, 404, 410];
const MISSING_FOR = HOUR;

const NO_PICTURE = 'Kein Bild vorhanden.';
const unavailable = (): HttpError => new HttpError(502, 'image-unavailable', 'Das Bild konnte nicht geladen werden.');

const limited = createLimit(6);
/** Pictures being looked up or downloaded right now, by file. */
const running = new Map<string, Promise<CachedImage>>();
/** Sources that did not answer, by host, and until when they are left alone. */
const pausedUntil = new Map<string, number>();
const isPaused = (host: string): boolean => (pausedUntil.get(host) ?? 0) > Date.now();

/** Age in milliseconds, null when the file does not exist. */
const ageOf = async (file: string): Promise<number | null> => {
  try {
    return Date.now() - (await stat(file)).mtimeMs;
  } catch {
    return null;
  }
};

const fromDisk = async (file: string): Promise<CachedImage | null> => {
  const handle = await open(file).catch(() => null);
  if (!handle) return null;
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(64), 0, 64, 0);
    const type = imageType(buffer.subarray(0, bytesRead));
    if (!type) return null;
    // pruneImages goes by this time. Once a day is precise enough and spares the disk.
    if (Date.now() - (await handle.stat()).mtimeMs > DAY) await utimes(file, new Date(), new Date()).catch(() => {});
    return { file, type };
  } finally {
    await handle.close();
  }
};

const readBody = async (answer: Response, silence: NodeJS.Timeout): Promise<Buffer> => {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of answer.body ?? []) {
    silence.refresh();
    size += part.length;
    if (size > MAX_BYTES) throw unavailable();
    parts.push(part);
  }
  return Buffer.concat(parts);
};

const fetchImage = async (net: Context['net'], url: string, file: string, missing: string): Promise<CachedImage> => {
  // Only an address the server cannot fetch at all has no host.
  const host = new URL(url).host || url.slice(0, 80);
  if (isPaused(host)) throw unavailable();
  const silent = new AbortController();
  const silence = setTimeout(() => silent.abort(), SILENCE_MS);
  const signal = AbortSignal.any([silent.signal, AbortSignal.timeout(MAX_MS)]);
  let bytes: Buffer;
  try {
    bytes = await readBody(await net.get(url, { signal, attempts: 1 }), silence);
  } catch (error) {
    if (error instanceof SourceError && error.status !== null && MISSING.includes(error.status)) {
      await mkdir(path.dirname(missing), { recursive: true });
      await writeFile(missing, '');
      throw notFound(NO_PICTURE);
    }
    if (signal.aborted || (error instanceof SourceError && error.status === null)) {
      // Several pictures were on their way at the same time, one line is enough.
      if (!isPaused(host)) log.warn(`${host} antwortet nicht. Eine Minute lang kommen von dort keine Kartenbilder.`);
      pausedUntil.set(host, Date.now() + PAUSE_MS);
    } else log.warn(`Das Kartenbild ${url} ließ sich nicht laden`, (error as Error).message);
    throw unavailable();
  } finally {
    clearTimeout(silence);
  }
  const type = imageType(bytes);
  if (!type) {
    log.warn(`Unter ${url} liegt kein Bild.`);
    throw unavailable();
  }
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomBytes(6).toString('hex')}.part`;
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return { file, type };
};

const loadImage = async (net: Context['net'], url: string | null, file: string): Promise<CachedImage> => {
  const known = await fromDisk(file);
  if (known) return known;
  const missing = `${file}.missing`;
  const missingFor = await ageOf(missing);
  // Far below zero it is from a time when the clock was ahead, and says nothing.
  if (!url || (missingFor !== null && Math.abs(missingFor) < MISSING_FOR)) throw notFound(NO_PICTURE);
  return limited(() => fetchImage(net, url, file, missing));
};

/** A card picture from the cache, fetched from the module's source on first use. */
export const getImage = async (ctx: Context, game: string, width: ImageWidth, ref: string): Promise<CachedImage> => {
  if (!IMAGE_NAME.test(ref)) throw badRequest('Ungültiger Bildname.');
  const module = ctx.games.find((g) => g.meta.id === game);
  if (!module) throw notFound(NO_PICTURE);
  const file = path.join(ctx.paths.images, module.meta.id, String(width), ref.slice(0, 2), ref);
  const current = running.get(file);
  if (current) return current;
  const image = loadImage(ctx.net, module.imageUrl(ref, width), file).finally(() => running.delete(file));
  running.set(file, image);
  return image;
};

/** Removes the pictures that were not used for the longest time until the cache is below 90 % of the limit. */
export const pruneImages = async (dir: string, maxBytes: number): Promise<void> => {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  const files: { file: string; size: number; used: number }[] = [];
  const names = entries.filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name));
  for (let i = 0; i < names.length; i += 64) {
    await Promise.all(
      names.slice(i, i + 64).map(async (file) => {
        const info = await stat(file).catch(() => null);
        if (info) files.push({ file, size: info.size, used: info.mtimeMs });
      }),
    );
  }
  let total = files.reduce((sum, { size }) => sum + size, 0);
  if (total <= maxBytes) return;
  files.sort((a, b) => a.used - b.used);
  for (const { file, size } of files) {
    if (total <= maxBytes * 0.9) return;
    await rm(file, { force: true });
    total -= size;
  }
};
