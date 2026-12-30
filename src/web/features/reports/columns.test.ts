import { afterEach, beforeEach, expect, test } from 'vitest';
import type { FieldId } from '#shared/report/config.ts';
import type { NumberField } from '#shared/report/field.ts';
import { reportFields } from '#shared/report/fields.ts';
import { SAMPLE_GAMES } from '#shared/report/sample.ts';
import { widthOf, widthOfFigures } from './columns.ts';

const fields = reportFields(SAMPLE_GAMES);
const field = (id: FieldId) => fields.find((candidate) => candidate.id === id)!;
const setLetters = (size: string) => {
  document.documentElement.style.fontSize = size;
};

beforeEach(() => setLetters('15px'));
afterEach(() => setLetters(''));

test('no word in the head of a column is cut off', () => {
  const stage = field('pokemon.stage');
  // It is 96 pixels wide, and there are gaps of 7 on both sides.
  expect(widthOf({ ...stage, label: 'Regulationszeichen' })[0]).toBeGreaterThanOrEqual(110);
  // Several words go below each other.
  expect(widthOf({ ...stage, label: 'Stufe oder Art einer Karte' })).toEqual(widthOf(stage));
});

test('columns grow with the letters, so that no amount is cut off in large text either', () => {
  const widths = () => [widthOf(field('name')), widthOfFigures(field('value') as NumberField, [104_269.74])];
  const usual = widths();
  setLetters('30px');
  expect(widths()).toEqual(usual.map(([least, share]) => [least * 2, share]));
});
