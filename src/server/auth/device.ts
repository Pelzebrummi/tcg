// Android also says Linux, so the order matters.
const DEVICES: [RegExp, string][] = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android-Gerät'],
  [/Windows/, 'Windows-PC'],
  [/Macintosh/, 'Mac'],
  [/CrOS/, 'Chromebook'],
  [/Linux/, 'Linux-PC'],
];

/** Short German name of the device behind a user agent. */
export const deviceName = (userAgent = ''): string =>
  DEVICES.find(([pattern]) => pattern.test(userAgent))?.[1] ?? 'Unbekanntes Gerät';
