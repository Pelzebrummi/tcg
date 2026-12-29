import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { inflateRawSync } from 'node:zlib';
import { type Entry, fromRandomAccessReaderPromise, RandomAccessReader, type ZipFile } from 'yauzl';

const WINDOW = 256 * 1024;
/** After so many files other events get their turn. Reading is synchronous and would keep them waiting for a minute. */
const FILES_PER_TURN = 50;

/** Reads through a window kept in memory. The dataset has tens of thousands of small entries next to each other. */
class WindowReader extends RandomAccessReader {
  readonly #fd: number;
  readonly size: number;
  #window = Buffer.alloc(0);
  #start = 0;
  #open = true;

  constructor(file: string) {
    super();
    this.#fd = openSync(file, 'r');
    this.size = fstatSync(this.#fd).size;
  }

  bytes(position: number, length: number): Buffer {
    if (position < this.#start || position + length > this.#start + this.#window.length) {
      const window = Buffer.allocUnsafe(Math.max(0, Math.min(Math.max(WINDOW, length), this.size - position)));
      let have = 0;
      while (have < window.length) {
        const read = readSync(this.#fd, window, have, window.length - have, position + have);
        if (read === 0) break;
        have += read;
      }
      this.#window = window.subarray(0, have);
      this.#start = position;
    }
    const from = position - this.#start;
    const found = this.#window.subarray(from, from + length);
    if (found.length < length) throw new Error('unexpected end of file');
    return found;
  }

  override read(buffer: Buffer, offset: number, length: number, position: number, done: (e: Error | null) => void) {
    try {
      this.bytes(position, length).copy(buffer, offset);
    } catch (error) {
      done(error as Error);
      return;
    }
    done(null);
  }

  override close(done: (e: Error | null) => void) {
    if (this.#open) closeSync(this.#fd);
    this.#open = false;
    done(null);
  }
}

export interface Archive {
  /** Paths below the version folder, for example sets/german/perfect-order.json. */
  names: string[];
  /** Null when the archive has no such file. */
  json(name: string): Promise<unknown>;
  close(): void;
}

/**
 * Opens the dataset zip without unpacking it to disk. Names start after the folder `<release>/v1/`.
 * Entries that `wanted` does not match are ignored, because holding all of them costs a lot of memory.
 */
export const openArchive = async (file: string, wanted: RegExp): Promise<Archive> => {
  const reader = new WindowReader(file);
  const damaged = (cause: unknown) => new Error('Die Kartendaten von CardCorpus sind beschädigt.', { cause });
  const entries = new Map<string, Entry>();
  let zip: ZipFile;
  try {
    zip = await fromRandomAccessReaderPromise(reader, reader.size, { autoClose: false });
    for await (const entry of zip.eachEntry()) {
      const name = /^[^/]+\/v\d+\/(.+\.json)$/.exec(entry.fileName)?.[1];
      if (name && wanted.test(name)) entries.set(name, entry);
    }
  } catch (error) {
    reader.close(() => {});
    throw damaged(error);
  }
  let served = 0;
  return {
    names: [...entries.keys()],
    json: async (name) => {
      if (++served % FILES_PER_TURN === 0) await nextTurn();
      const entry = entries.get(name);
      if (!entry) return null;
      try {
        const { fileDataStart } = await zip.readLocalFileHeaderPromise(entry, { minimal: true });
        const raw = reader.bytes(fileDataStart, entry.compressedSize);
        const body = entry.compressionMethod === 0 ? raw : inflateRawSync(raw);
        return JSON.parse(body.toString('utf8')) as unknown;
      } catch (error) {
        throw damaged(error);
      }
    },
    close: () => zip.close(),
  };
};
