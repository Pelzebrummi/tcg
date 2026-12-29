const starts = (bytes: Buffer, text: string, at = 0): boolean =>
  bytes.subarray(at, at + text.length).toString('latin1') === text;

/** Content type of a picture by its first bytes, null for everything a browser should not get from us. */
export const imageType = (bytes: Buffer): string | null => {
  if (starts(bytes, '\xff\xd8\xff')) return 'image/jpeg';
  if (starts(bytes, '\x89PNG\r\n\x1a\n')) return 'image/png';
  if (starts(bytes, 'RIFF') && starts(bytes, 'WEBP', 8)) return 'image/webp';
  // The brands follow the word ftyp; avif may be the main one or one of the compatible ones.
  if (starts(bytes, 'ftyp', 4)) {
    const brands = bytes.subarray(8, Math.min(bytes.length, bytes.readUInt32BE(0))).toString('latin1');
    if (/avi[fs]/.test(brands)) return 'image/avif';
  }
  return null;
};
