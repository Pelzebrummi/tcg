import type { Day } from '#shared/days.ts';

/** Names of files may have 255 bytes. This leaves room for the rest of the name and for a "(1)" of the browser. */
const MAX_TITLE_BYTES = 180;

const clusters = new Intl.Segmenter('de', { granularity: 'grapheme' });

/** Refused by Windows, macOS or iOS, or invisible. Only the joiner stays, which makes one emoji out of several. */
const FORBIDDEN = /(?:[\\/:*?"<>|\p{Cc}\p{Zl}\p{Zp}]|(?!\u200d)\p{Cf})+/gu;

const plain = (title: string): string => {
  const text = title.replace(FORBIDDEN, ' ').replace(/\s+/g, ' ').trim();
  let short = '';
  for (const { segment } of clusters.segment(text)) {
    if (Buffer.byteLength(short + segment) > MAX_TITLE_BYTES) break;
    short += segment;
  }
  return short.trim();
};

export const fileName = (title: string, day: Day, format: string): string =>
  `${['Kartei', plain(title), day].filter(Boolean).join(' ')}.${format}`;

const GERMAN: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' };

/** For programs that only know plain letters in a name. */
const ascii = (name: string): string =>
  name
    .replace(/[äöüÄÖÜß]/g, (letter) => GERMAN[letter]!)
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/["\\]/g, '')
    .replace(/\s+/g, ' ');

/** content-disposition for a download. The part with * has the real name, see RFC 6266. */
export const attachment = (name: string): string => {
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii(name)}"; filename*=UTF-8''${encoded}`;
};
