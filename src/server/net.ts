import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, renameSync, rmSync, statSync } from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';

/** An outside source did not deliver. The message is German and may be shown. */
export class SourceError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null, cause?: unknown) {
    super(message, { cause });
    this.status = status;
  }
}

export interface RequestOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Longest wait for the answer to begin. */
  timeoutMs?: number;
  attempts?: number;
}

export interface Net {
  /** GET that retries and only returns successful answers (also 304 when a condition was sent). */
  get(url: string, options?: RequestOptions): Promise<Response>;
  /** Downloads to `file`, continuing an interrupted download, and checks the checksum. */
  download(
    url: string,
    file: string,
    options?: { signal?: AbortSignal; sha256?: string; onProgress?: (received: number, total: number | null) => void },
  ): Promise<void>;
}

/** Smallest gap between two requests to a host in milliseconds. tcgcsv.com asks for 100. */
const PAUSES: Record<string, number> = { 'tcgcsv.com': 120 };
const WAITS = [1000, 4000, 10_000];

export const sha256Of = async (file: string): Promise<string> => {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
};

export const createNet = (version: string, waits: readonly number[] = WAITS): Net => {
  const agent = `Kartei/${version.split('+')[0]} (self-hosted card collection)`;
  const nextSlot = new Map<string, number>();

  const takeSlot = async (host: string, signal?: AbortSignal) => {
    const pause = PAUSES[host];
    if (!pause) return;
    const at = Math.max(Date.now(), nextSlot.get(host) ?? 0);
    nextSlot.set(host, at + pause);
    await sleep(at - Date.now(), undefined, { signal });
  };

  const get: Net['get'] = async (url, { signal, headers, timeoutMs = 30_000, attempts = waits.length + 1 } = {}) => {
    const { host } = new URL(url);
    for (let attempt = 1; ; attempt++) {
      signal?.throwIfAborted();
      await takeSlot(host, signal);
      const timer = new AbortController();
      const timeout = setTimeout(() => timer.abort(new Error('Zeitüberschreitung')), timeoutMs);
      let failure: SourceError;
      let wait = waits[Math.min(attempt, waits.length) - 1] ?? 0;
      try {
        const answer = await fetch(url, {
          headers: { 'user-agent': agent, ...headers },
          signal: signal ? AbortSignal.any([signal, timer.signal]) : timer.signal,
        });
        if (answer.ok || answer.status === 304) return answer;
        await answer.body?.cancel();
        failure = new SourceError(`${host} antwortet mit Fehler ${answer.status}.`, answer.status);
        const retryAfter = Number(answer.headers.get('retry-after'));
        if (retryAfter > 0) wait = Math.max(wait, Math.min(60, retryAfter) * 1000);
        if (answer.status < 500 && answer.status !== 429 && answer.status !== 408) throw failure;
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof SourceError) throw error;
        failure = new SourceError(`${host} ist nicht erreichbar.`, null, error);
      } finally {
        clearTimeout(timeout);
      }
      if (attempt >= attempts) throw failure;
      await sleep(wait, undefined, { signal });
    }
  };

  const download: Net['download'] = async (url, file, { signal, sha256, onProgress } = {}) => {
    const part = `${file}.part`;
    for (let attempt = 1; ; attempt++) {
      try {
        let have = existsSync(part) ? statSync(part).size : 0;
        const answer = await get(url, { signal, headers: have > 0 ? { range: `bytes=${have}-` } : {} });
        const resumed = answer.status === 206;
        if (!resumed) have = 0;
        const length = Number(answer.headers.get('content-length')) || null;
        const total = length === null ? null : have + length;
        let received = have;
        const count = new Transform({
          transform(chunk: Buffer, _encoding, done) {
            received += chunk.length;
            onProgress?.(received, total);
            done(null, chunk);
          },
        });
        if (!answer.body) throw new SourceError('Die Antwort war leer.');
        await pipeline(
          Readable.fromWeb(answer.body as never),
          count,
          createWriteStream(part, { flags: resumed ? 'a' : 'w' }),
          { signal },
        );
        if (total !== null && received !== total) throw new SourceError('Der Download wurde unterbrochen.');
        if (sha256 && (await sha256Of(part)) !== sha256.toLowerCase()) {
          rmSync(part, { force: true });
          throw new SourceError(`Die Prüfsumme von ${url.split('/').at(-1)} stimmt nicht.`);
        }
        renameSync(part, file);
        return;
      } catch (error) {
        signal?.throwIfAborted();
        // 416: the partial file does not fit the current file any more.
        const status = error instanceof SourceError ? error.status : null;
        if (status === 416) rmSync(part, { force: true });
        else if (status !== null && status < 500) throw error;
        if (attempt > waits.length) {
          throw error instanceof SourceError ? error : new SourceError('Der Download ist fehlgeschlagen.', null, error);
        }
        await sleep(waits[attempt - 1] ?? 0, undefined, { signal });
      }
    }
  };

  return { get, download };
};
