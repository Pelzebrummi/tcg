import { expect, test } from 'vitest';
import { reportFields } from '#shared/report/fields.ts';
import { SAMPLE_GAMES } from '#shared/report/sample.ts';
import { widthOf } from './columns.ts';

test('no word in the head of a column is cut off', () => {
  const stage = reportFields(SAMPLE_GAMES).find(({ id }) => id === 'pokemon.stage')!;
  // It is 96 pixels wide, and there are gaps of 7 on both sides.
  expect(widthOf({ ...stage, label: 'Regulationszeichen' })[0]).toBeGreaterThanOrEqual(110);
  // Several words go below each other.
  expect(widthOf({ ...stage, label: 'Stufe oder Art einer Karte' })).toEqual(widthOf(stage));
});
