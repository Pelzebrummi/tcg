import { randomBytes } from 'node:crypto';
import { mkdir, open, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ImageWidth } from '#games/types.ts';
import type { AppContext } from '../context.ts';
import { badRequest, HttpError, notFound } from '../http.ts';
import { SourceError } from '../net.ts';
import { createLimit } from './limit.ts';
import { imageType } from './type.ts';

export interface CachedImage {
  file: string;
  /** For example image/avif. */
  type: string;
}

type Context = Pick<AppContext, 'games' | 'net' | 'paths'>;

const DAY = 86_400_000;
/** Card pictures have 20 to 300 KB. Anything far beyond is not one. */
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_MS = 30_000;

const NO_PICTURE = 'Kein Bild vorhanden.';
const unavailable = (): HttpError => new HttpError(502, 'image-unavailable', 'Das Bild konnte nicht geladen werden.');

const limited = createLimit(6);
/** Pictures being looked up or downloaded right now, by file. */
const running = new Map<string, Promise<CachedImage>>();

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

const readBody = async (answer: Response): Promise<Buffer> => {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of answer.body ?? []) {
    size += part.length;
    if (size > MAX_BYTES) throw unavailable();
    parts.push(part);
  }
  return Buffer.concat(parts);
};

const fetchImage = async (net: Context['net'], url: string, file: string, missing: string): Promise<CachedImage> => {
  let bytes: Buffer;
  try {
    // The signal also ends a download that stalls after it has begun.
    const signal = AbortSignal.timeout(MAX_MS);
    bytes = await readBody(await net.get(url, { signal, timeoutMs: 15_000, attempts: 2 }));
  } catch (error) {
    if (error instanceof SourceError && (error.status === 404 || error.status === 410)) {
      await mkdir(path.dirname(missing), { recursive: true });
      await writeFile(missing, '');
      throw notFound(NO_PICTURE);
    }
    throw unavailable();
  }
  const type = imageType(bytes);
  if (!type) throw unavailable();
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
  if (!url || (missingFor !== null && missingFor < DAY)) throw notFound(NO_PICTURE);
  return limited(() => fetchImage(net, url, file, missing));
};

/** A card picture from the cache, fetched from the module's source on first use. */
export const getImage = async (ctx: Context, game: string, width: ImageWidth, ref: string): Promise<CachedImage> => {
  // Becomes part of a path, so nothing but plain characters gets through.
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(ref)) throw badRequest('Ungültiger Bildname.');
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
