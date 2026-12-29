import { expect, test } from 'vitest';
import { fitNumber } from './scan.ts';

test('any character in front of three digits is the beta sign', () => {
  for (const line of ['β066', 'B066', '0066', '8066', '6066', 'ß066', 'BO66', ' B 066.']) {
    expect(fitNumber('β066', [line]), line).toBe(1);
    expect(fitNumber('066', [line]), line).toBe(0);
  }
});

test('three digits alone are the number of every other run', () => {
  expect(fitNumber('066', ['UNIT', '066'])).toBe(1);
  expect(fitNumber('β066', ['066'])).toBe(0);
  expect(fitNumber('067', ['066'])).toBe(0);
});

test('keeps the letters of double numbers', () => {
  expect(fitNumber('005a', ['005a'])).toBe(1);
  expect(fitNumber('005b', ['005a'])).toBe(0);
  expect(fitNumber('005', ['005a'])).toBe(0);
  expect(fitNumber('β005b', ['8005B'])).toBe(1);
});

test('does not take digits out of longer lines', () => {
  expect(fitNumber('001', ['MS01'])).toBe(0);
  expect(fitNumber('180', ['WE18000'])).toBe(0);
  expect(fitNumber('100', ['Give a rival Unit -100 power'])).toBe(0);
  expect(fitNumber('028', ['028/099'])).toBe(0);
  expect(fitNumber('066', [])).toBe(0);
});
