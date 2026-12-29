import { randomBytes, randomInt, type ScryptOptions, scrypt, timingSafeEqual } from 'node:crypto';
import { createLimit } from '../images/limit.ts';

const LOG_N = 15;
const R = 8;
const P = 1;
const KEY_BYTES = 32;
const SALT_BYTES = 16;

/** Files are read by the same four threads. Two of them stay free, so that the app does not wait for passwords. */
const limited = createLimit(2);

const derive = (
  password: string,
  salt: Buffer,
  bytes: number,
  { logN, r, p }: { logN: number; r: number; p: number },
) =>
  limited(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        const N = 2 ** logN;
        // scrypt needs 128 * N * r bytes, and Node's limit of 32 MB is just too low for that.
        const options: ScryptOptions = { N, r, p, maxmem: 128 * r * (N + p + 2) };
        // Keyboards send umlauts as one character or as two.
        scrypt(password.normalize('NFC'), salt, bytes, options, (error, key) => (error ? reject(error) : resolve(key)));
      }),
  );

const encode = (salt: Buffer, key: Buffer): string =>
  `$scrypt$ln=${LOG_N},r=${R},p=${P}$${salt.toString('base64')}$${key.toString('base64')}`;

/** The result names its own parameters, so they can be raised later without locking anybody out. */
export const hashPassword = async (password: string): Promise<string> => {
  const salt = randomBytes(SALT_BYTES);
  return encode(salt, await derive(password, salt, KEY_BYTES, { logN: LOG_N, r: R, p: P }));
};

export const verifyPassword = async (password: string, stored: string): Promise<boolean> => {
  const m = /^\$scrypt\$ln=(\d+),r=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/.exec(stored);
  if (!m) return false;
  const key = Buffer.from(m[5]!, 'base64');
  const cost = { logN: Number(m[1]), r: Number(m[2]), p: Number(m[3]) };
  return timingSafeEqual(await derive(password, Buffer.from(m[4]!, 'base64'), key.length, cost), key);
};

/** Fits no password. Checking against it costs as much time as checking a real one. */
export const UNKNOWN_PASSWORD = encode(randomBytes(SALT_BYTES), randomBytes(KEY_BYTES));

/** Without i, l, o, 0 and 1, which look alike. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Easy to copy by hand, for example kx7p-mq4n-w2he-9tuc. */
export const readablePassword = (): string =>
  Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join(
    '-',
  );
