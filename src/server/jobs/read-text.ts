import { type Net, SourceError } from '../net.ts';

/** Longest wait for a whole answer. Net itself only watches how long the answer takes to begin. */
const TRANSFER_MS = 180_000;

export interface TextAnswer {
  /** null when the source answered 304, not modified. */
  text: string | null;
  etag: string | null;
}

/** Reads an answer completely. A broken or stalled transfer is tried once more. */
export const readText = async (net: Net, url: string, signal: AbortSignal, etag?: string): Promise<TextAnswer> => {
  for (let attempt = 1; ; attempt++) {
    try {
      const answer = await net.get(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(TRANSFER_MS)]),
        headers: etag ? { 'if-none-match': etag } : {},
      });
      if (answer.status === 304) return { text: null, etag: etag ?? null };
      return { text: await answer.text(), etag: answer.headers.get('etag') };
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof SourceError) throw error;
      if (attempt === 2)
        throw new SourceError(`Die Übertragung von ${new URL(url).host} wurde unterbrochen.`, null, error);
    }
  }
};
