import {
  closeSync,
  existsSync,
  fstatSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  truncateSync,
  writeSync,
} from 'node:fs';
import path from 'node:path';
import { DIM } from './fingerprint.ts';

// gallery.bin comes ready-made with the models: 'KGAL', length of the header (uint32), header as JSON, picture ids
// joined by line breaks and in ascending order, then DIM signed bytes per picture.
// extra.bin is written here for pictures that are newer: 'KEXT', length of the header, header, then one record per
// picture: length of the id (uint16), id, DIM signed bytes.

const FORMAT = 1;
export const galleryFile = (dir: string): string => path.join(dir, 'gallery.bin');
const extraFile = (dir: string): string => path.join(dir, 'extra.bin');

export interface Fingerprint {
  image: string;
  vector: Int8Array;
}

interface GalleryHeader {
  format: number;
  date: string;
  /** Names the matcher the fingerprints were made with. Those of another model cannot be compared. */
  model: string;
  count: number;
  dim: number;
  idBytes: number;
}

export interface Gallery {
  count: number;
  date: string;
  /** DIM values per picture, shifted by 128, because the search multiplies unsigned bytes. */
  vectors: Uint8Array;
  image(row: number): string;
  rowOf(image: string): number | null;
}

const start = (magic: string, header: object): Buffer => {
  const json = Buffer.from(JSON.stringify(header));
  const size = Buffer.alloc(4);
  size.writeUInt32LE(json.length);
  return Buffer.concat([Buffer.from(magic, 'latin1'), size, json]);
};

const bytes = (vector: Int8Array): Uint8Array => new Uint8Array(vector.buffer, vector.byteOffset, vector.length);

const damaged = (file: string) => new Error(`${path.basename(file)} ist beschädigt.`);

const readExactly = (fd: number, target: Uint8Array, position: number): void => {
  for (let done = 0; done < target.length; ) {
    // One read may not exceed 2 GB, and a file system may deliver less than asked for.
    const got = readSync(fd, target, done, Math.min(target.length - done, 1 << 28), position + done);
    if (got === 0) throw new Error('unexpected end of file');
    done += got;
  }
};

export const writeGallery = (
  dir: string,
  { date, model }: { date: string; model: string },
  items: readonly Fingerprint[],
): void => {
  const sorted = items.toSorted((a, b) => (a.image < b.image ? -1 : a.image > b.image ? 1 : 0));
  const ids = Buffer.from(sorted.map((item) => item.image).join('\n'));
  const header: GalleryHeader = { format: FORMAT, date, model, count: sorted.length, dim: DIM, idBytes: ids.length };
  const file = galleryFile(dir);
  const fd = openSync(`${file}.part`, 'w');
  try {
    writeSync(fd, start('KGAL', header));
    writeSync(fd, ids);
    for (let i = 0; i < sorted.length; i += 4096)
      writeSync(fd, Buffer.concat(sorted.slice(i, i + 4096).map((item) => bytes(item.vector))));
  } finally {
    closeSync(fd);
  }
  renameSync(`${file}.part`, file);
};

const openGallery = (dir: string) => {
  const file = galleryFile(dir);
  const fd = openSync(file, 'r');
  try {
    const head = Buffer.alloc(8);
    readExactly(fd, head, 0);
    if (head.toString('latin1', 0, 4) !== 'KGAL') throw damaged(file);
    const json = Buffer.alloc(head.readUInt32LE(4));
    readExactly(fd, json, 8);
    const header = JSON.parse(json.toString()) as GalleryHeader;
    const ids = 8 + json.length;
    const size = ids + header.idBytes + header.count * DIM;
    if (header.format !== FORMAT || header.dim !== DIM || fstatSync(fd).size !== size) throw damaged(file);
    const idBlock = Buffer.alloc(header.idBytes);
    readExactly(fd, idBlock, ids);
    return { fd, header, idBlock, vectorsAt: ids + header.idBytes };
  } catch (error) {
    closeSync(fd);
    throw error;
  }
};

/** Reads extra.bin as far as it is complete. `end` is where the next record belongs. */
export const readExtra = (dir: string, model: string): { items: Fingerprint[]; end: number } => {
  const none = { items: [], end: 0 };
  const file = extraFile(dir);
  if (!existsSync(file)) return none;
  const data = readFileSync(file);
  if (data.length < 8 || data.toString('latin1', 0, 4) !== 'KEXT') return none;
  let end = 8 + data.readUInt32LE(4);
  if (end > data.length) return none;
  const header = JSON.parse(data.toString('utf8', 8, end)) as Pick<GalleryHeader, 'format' | 'model'>;
  if (header.format !== FORMAT || header.model !== model) return none;
  const items: Fingerprint[] = [];
  while (end + 2 <= data.length) {
    const idEnd = end + 2 + data.readUInt16LE(end);
    if (idEnd + DIM > data.length) break;
    items.push({
      image: data.toString('utf8', end + 2, idEnd),
      vector: new Int8Array(data.buffer, data.byteOffset + idEnd, DIM),
    });
    end = idEnd + DIM;
  }
  return { items, end };
};

/** Adds fingerprints of pictures the gallery does not contain. Safe against being killed halfway. */
export const appendExtra = (dir: string, items: readonly Fingerprint[]): void => {
  if (items.length === 0) return;
  const { fd: galleryFd, header } = openGallery(dir);
  closeSync(galleryFd);
  const { end } = readExtra(dir, header.model);
  const file = extraFile(dir);
  if (end > 0) truncateSync(file, end);
  else rmSync(file, { force: true });
  const records = items.map(({ image, vector }) => {
    if (vector.length !== DIM) throw new Error(`Fingerprint of ${image} has ${vector.length} values`);
    const id = Buffer.from(image);
    const size = Buffer.alloc(2);
    size.writeUInt16LE(id.length);
    return Buffer.concat([size, id, bytes(vector)]);
  });
  const fd = openSync(file, 'a');
  try {
    writeSync(
      fd,
      Buffer.concat([...(end > 0 ? [] : [start('KEXT', { format: FORMAT, model: header.model })]), ...records]),
    );
  } finally {
    closeSync(fd);
  }
};

/** Pictures that have a fingerprint, so a job can find the missing ones. */
export const knownImages = (dir: string): Set<string> => {
  const { fd, header, idBlock } = openGallery(dir);
  closeSync(fd);
  const known = new Set(header.count > 0 ? idBlock.toString().split('\n') : []);
  for (const item of readExtra(dir, header.model).items) known.add(item.image);
  return known;
};

export const loadGallery = (dir: string): Gallery => {
  const { fd, header, idBlock, vectorsAt } = openGallery(dir);
  try {
    const extra = readExtra(dir, header.model).items;
    const count = header.count + extra.length;
    const vectors = new Uint8Array(count * DIM);
    readExactly(fd, vectors.subarray(0, header.count * DIM), vectorsAt);
    extra.forEach((item, i) => {
      vectors.set(bytes(item.vector), (header.count + i) * DIM);
    });
    // Flipping the highest bit turns a signed byte into the same value plus 128.
    const words = new Uint32Array(vectors.buffer);
    for (let i = 0; i < words.length; i++) words[i] = words[i]! ^ 0x80808080;

    // Hundreds of thousands of strings would need several times the memory of the plain bytes.
    const idEnds = new Uint32Array(header.count);
    for (let row = 0, at = 0; row < header.count; row++) {
      const end = idBlock.indexOf(10, at);
      idEnds[row] = end < 0 ? idBlock.length : end;
      at = idEnds[row]! + 1;
    }
    const image = (row: number): string =>
      row < header.count
        ? idBlock.toString('utf8', row === 0 ? 0 : idEnds[row - 1]! + 1, idEnds[row])
        : extra[row - header.count]!.image;
    const extraRows = new Map(extra.map((item, i) => [item.image, header.count + i]));
    const rowOf = (wanted: string): number | null => {
      let low = 0;
      let high = header.count - 1;
      while (low <= high) {
        const middle = (low + high) >> 1;
        const found = image(middle);
        if (found === wanted) return middle;
        if (found < wanted) low = middle + 1;
        else high = middle - 1;
      }
      return extraRows.get(wanted) ?? null;
    };
    return { count, date: header.date, vectors, image, rowOf };
  } finally {
    closeSync(fd);
  }
};
