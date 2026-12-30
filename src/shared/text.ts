/**
 * Makes names comparable: lower case, full-width letters narrowed, accents removed from Latin letters.
 * Japanese voiced marks stay, because they make a different syllable.
 */
export const fold = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/** The code of the set before a number, "OP01-" in "OP01-004". Without a digit it is part of the number: "S-P 7". */
const SET_CODE = /^.*\d.*-(?=\D*\d)/;

/** The part a person would type: "012/088" becomes "12", "TG05/TG30" "TG5", "005a" "5A" and "OP01-004" "OP01-4". */
export const shortNumber = (number: string): string => {
  const printed = (number.split('/')[0] ?? '').trim().toUpperCase();
  const code = SET_CODE.exec(printed)?.[0] ?? '';
  return code + printed.slice(code.length).replace(/^([^\d]*)0+(?=\d)/, '$1');
};

/** Sorts 2 before 10, plain numbers before prefixed ones such as TG05, and 5a before 5b. Set codes do not count. */
export const numberSort = (number: string | null): number => {
  const m = /^([^\d]*)(\d*)(.*)$/.exec(shortNumber(number ?? '').replace(SET_CODE, ''));
  if (!m?.[0]) return Number.MAX_SAFE_INTEGER;
  const letters = (s: string) =>
    [
      ...s
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .padEnd(3, '@')
        .slice(0, 3),
    ].reduce((n, c) => n * 27 + c.charCodeAt(0) - 64, 0);
  const suffix = m[3] ? Math.min(99, m[3].toUpperCase().charCodeAt(0) - 64) : 0;
  return letters(m[1]!) * 1e8 + Number((m[2] || '0').slice(0, 6)) * 100 + Math.max(0, suffix);
};
