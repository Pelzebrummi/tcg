import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type { SourceIo } from '#games/types.ts';
import { readPriceRefs } from '../db/catalog-writer.ts';
import { SourceError, sha256Of } from '../net.ts';
import { createCopies, needsCopy } from './copies.ts';
import { readText } from './read-text.ts';
import type { Work } from './work.ts';

const megabytes = (bytes: number): string => (bytes / 1e6).toFixed(0);
/** How much of the whole work a download is, so the bar does not stand still meanwhile. */
const DOWNLOAD = 0.1;

/** The outside world as a catalogue module sees it. `onIncomplete` learns that it had to leave something out. */
export const createSourceIo = (work: Work, onIncomplete: () => void = () => {}): SourceIo => {
  const { net, dir, signal, events } = work;
  const copies = createCopies(work);
  let part = 0;

  const text = async (url: string, changed?: Date | null): Promise<string> => {
    const content = needsCopy(url)
      ? (await copies.read(url, changed)).text
      : ((await readText(net, url, signal)).text ?? '');
    events.alive();
    return content;
  };

  return {
    signal,
    text: (url) => text(url),
    json: async <T>(url: string, changed?: Date | null): Promise<T> => {
      const content = await text(url, changed);
      try {
        return JSON.parse(content) as T;
      } catch (error) {
        throw new SourceError(`Die Antwort von ${new URL(url).host} ist unlesbar.`, null, error);
      }
    },
    download: async (url, name, check) => {
      const file = path.join(dir, name);
      mkdirSync(path.dirname(file), { recursive: true });
      if (check && existsSync(file) && (await sha256Of(file)) === check.sha256.toLowerCase()) return file;
      await net.download(url, file, {
        signal,
        sha256: check?.sha256,
        onProgress: (received, total) =>
          events.progress(
            part + (total ? (DOWNLOAD * received) / total : 0),
            `Herunterladen: ${megabytes(received)}${total === null ? '' : ` von ${megabytes(total)}`} MB`,
          ),
      });
      return file;
    },
    progress: (value, message) => {
      part = value;
      events.progress(value, message);
    },
    note: events.note,
    incomplete: (message) => {
      onIncomplete();
      events.note(`${message} Kartei versucht es morgen wieder.`);
    },
    previousPrices: (under) => {
      // The import has already emptied the tables on its own connection; another one still sees the last state.
      const reader = new BetterSqlite3(work.catalogFile, { readonly: true });
      try {
        return readPriceRefs(reader, work.module.meta.id, under);
      } finally {
        reader.close();
      }
    },
  };
};
