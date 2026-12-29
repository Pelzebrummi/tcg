import type { IncomingMessage } from 'node:http';
import sharp from 'sharp';
import { badRequest, HttpError } from '../http.ts';
import { imageType } from '../images/type.ts';

const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Collects the raw body of a request. One that is too large is read to its end nevertheless, because a browser does
 * not show an answer that arrives while it is still sending.
 */
export const readBody = async (body: IncomingMessage): Promise<Buffer> => {
  const parts: Buffer[] = [];
  let size = 0;
  try {
    for await (const part of body as AsyncIterable<Buffer>) {
      size += part.length;
      if (size <= MAX_BYTES) parts.push(part);
      else parts.length = 0;
    }
  } catch {
    throw badRequest('Das Foto ist nicht vollständig angekommen. Bitte versuche es noch einmal.');
  }
  if (size > MAX_BYTES) throw new HttpError(413, 'too-large', 'Das Foto ist zu groß. Möglich sind bis zu 20 MB.');
  return Buffer.concat(parts);
};

const HEIC = /^ftyp(hei[cfimsx]|hev[cmsx]|mif1|msf1)$/;

/** Refuses everything but a complete JPEG. Only the content counts, because the content type is often a guess. */
export const checkPhoto = async (bytes: Buffer): Promise<void> => {
  if (bytes.length === 0) throw badRequest('Das Foto ist leer. Bitte nimm es noch einmal auf.');
  const type = imageType(bytes);
  if (type === 'image/png') throw badRequest('Das ist ein Bild im Format PNG. Kartei braucht ein Foto als JPEG.');
  if (type === null && HEIC.test(bytes.toString('latin1', 4, 12)))
    throw badRequest(
      'Das Foto hat das Format HEIC. Kartei braucht JPEG. Auf dem iPhone stellst du das unter Einstellungen, Kamera, Formate um.',
    );
  if (type !== 'image/jpeg') throw badRequest('Diese Datei ist kein Foto im Format JPEG.');
  try {
    // Decoded small, which is fast and still notices a file that ends too early.
    await sharp(bytes, { failOn: 'error' }).resize(64, 64, { fit: 'inside' }).raw().toBuffer();
  } catch {
    throw badRequest('Das Foto ist beschädigt. Bitte nimm es noch einmal auf.');
  }
};
