import { expect, test } from 'vitest';
import { fitNumber } from './scan.ts';

test('finds a number inside a longer line', () => {
  expect(fitNumber('039/128', ['039/12817/30'])).toBe(1);
  expect(fitNumber('039/128', ['Illus. Mina Nakai', 'H DRI DE 039/128 ●'])).toBe(1);
});

test('finds a number printed without its leading zeros and the other way round', () => {
  expect(fitNumber('039/128', ['39/128'])).toBe(1);
  expect(fitNumber('39/128', ['039/128'])).toBe(1);
  expect(fitNumber('TG05/TG30', ['TG05/TG30'])).toBe(1);
});

test('letters that look like digits do not matter', () => {
  expect(fitNumber('015/088', ['O I5 / O8B'])).toBe(1);
});

test('one wrong, missing or additional character counts less', () => {
  expect(fitNumber('039/128', ['039/123'])).toBe(0.6);
  expect(fitNumber('139/128', ['139/12'])).toBe(0.6);
  expect(fitNumber('139/128', ['1391128'])).toBe(0.6);
  expect(fitNumber('139/128', ['x']) + fitNumber('139/128', ['139/256'])).toBe(0);
});

test('the end of a longer number is only a hint', () => {
  expect(fitNumber('39/128', ['139/128'])).toBe(0.7);
});

test('a short number without total counts half and only on its own', () => {
  expect(fitNumber('25', ['Nr. 25'])).toBe(0.5);
  expect(fitNumber('25', ['1258'])).toBe(0);
});

test('a print of four separate cards fits the number of each one', () => {
  expect(fitNumber('057/S-P 058/S-P 059/S-P 060/S-P', ['Illus. aky', '059/S-P'])).toBe(1);
  expect(fitNumber('057/S-P 058/S-P 059/S-P 060/S-P', ['061/S-P'])).toBe(0.6);
  expect(fitNumber('No. 025', ['LV. 12 No.025'])).toBe(1);
});

test('nothing read, nothing fits', () => {
  expect(fitNumber('039/128', [])).toBe(0);
  expect(fitNumber('039/128', ['', '***'])).toBe(0);
  expect(fitNumber('', ['039/128'])).toBe(0);
});
