import { globSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { crc32, deflateRaw } from 'node:zlib';

const deflate = promisify(deflateRaw);

/** 1 January 2027, 00:00. With a fixed time the same files always make the same archive. */
const DAY = ((2027 - 1980) << 9) | (1 << 5) | 1;
/** Names are UTF-8. */
const UTF8 = 0x0800;
const DEFLATED = 8;

/**
 * Packs a folder. The tar of Windows can do it as well, but crashes now and then on many files. Without the extensions
 * for archives above 4 GB or 65535 files, which are refused.
 */
export const zip = async (dir: string, file: string): Promise<void> => {
  const names = globSync('**/*', { cwd: dir })
    .filter((name) => statSync(path.join(dir, name)).isFile())
    .map((name) => name.replaceAll('\\', '/'))
    .sort();
  if (names.length > 65_535) throw new Error(`${dir} has too many files for a zip file`);
  const bodies: Buffer[] = [];
  const list: Buffer[] = [];
  let offset = 0;
  // Some at a time: together they use all cores, and never all files are in memory at once.
  for (let at = 0; at < names.length; at += 64) {
    const packed = await Promise.all(
      names.slice(at, at + 64).map(async (name) => {
        const data = readFileSync(path.join(dir, name));
        return { name: Buffer.from(name), data, small: await deflate(data, { level: 9 }) };
      }),
    );
    for (const { name, data, small } of packed) {
      // The part both headers have in common.
      const facts = Buffer.alloc(26);
      facts.writeUInt16LE(20, 0);
      facts.writeUInt16LE(UTF8, 2);
      facts.writeUInt16LE(DEFLATED, 4);
      facts.writeUInt16LE(DAY, 8);
      facts.writeUInt32LE(crc32(data), 10);
      facts.writeUInt32LE(small.length, 14);
      facts.writeUInt32LE(data.length, 18);
      facts.writeUInt16LE(name.length, 22);
      bodies.push(Buffer.from('PK\x03\x04'), facts, name, small);
      const rest = Buffer.alloc(14);
      rest.writeUInt32LE(offset, 10);
      list.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), facts, rest, name);
      offset += 4 + facts.length + name.length + small.length;
    }
  }
  const index = Buffer.concat(list);
  if (offset + index.length > 0xffffffff) throw new Error(`${dir} is too large for a zip file`);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  writeFileSync(file, Buffer.concat([...bodies, index, end]));
};
