import { expect, test } from 'vitest';
import { cyberpunk } from '#games/cyberpunk/index.ts';
import { pokemon } from '#games/pokemon/index.ts';
import { decide, type Match } from './decide.ts';
import type { Print } from './prints.ts';

const card = (set: string, lang: string, number: string, group: string | null, more: Partial<Print> = {}): Print => ({
  key: `pokemon/${set}/${number.split('/')[0]}`,
  game: 'pokemon',
  langs: [lang],
  number,
  group,
  setNames: [set],
  image: null,
  reprint: false,
  ...more,
});
const german = card('german/perfect-order', 'de', '012/088', 'g1', { setNames: ['Optimale Ordnung', 'Perfect Order'] });
const english = card('english/perfect-order', 'en', '012/088', 'g1', { setNames: ['Perfect Order'] });
const japanese = card('japanese/nihil-zero', 'ja', '012/080', 'g1', { setNames: ['ムニキスゼロ', 'Nihil Zero'] });
const korean = card('korean/nullifying-zero', 'ko', '012/080', 'g1', { setNames: ['니힐제로', 'Nullifying Zero'] });
const other = card('english/obsidian-flames', 'en', '125/197', 'g2');

const match = (print: Print, similarity: number, variantKey: string | null = null): Match => ({
  print,
  similarity,
  variantKey,
});
const GERMAN = ['Schwäche', 'Rückzug', 'Lege diese Karte auf deinen Ablagestapel'];
const run = (matches: Match[], lines: string[], more: Partial<Parameters<typeof decide>[0]> = {}) =>
  decide({ game: pokemon, matches, lines, preferredLang: 'de', sameCard: () => [], numbers: () => [], ...more });
const keys = (result: ReturnType<typeof decide>) => result.candidates.map((candidate) => candidate.printKey);

test('picture, number and language agree: sure', () => {
  const result = run(
    [match(english, 0.95), match(german, 0.94), match(japanese, 0.93), match(other, 0.7)],
    [...GERMAN, '012/088'],
  );
  expect(result).toMatchObject({ certainty: 'sure', lang: 'de' });
  expect(result.candidates[0]).toMatchObject({ printKey: german.key, similarity: 0.94, numberFits: true });
  // English is the same card in another language and no alternative, the Japanese print is one.
  expect(keys(result)).toEqual([german.key, japanese.key, other.key]);
});

test('the number decides between reprints with the same picture', () => {
  const old = card('german/base-set', 'de', '4/102', 'g3', { setNames: ['Grundset', 'Base Set'] });
  const newer = card('german/base-set-2', 'de', '4/130', 'g3', { setNames: ['Grundset 2', 'Base Set 2'] });
  expect(keys(run([match(old, 0.95), match(newer, 0.93)], [...GERMAN, '4/130']))[0]).toBe(newer.key);
  expect(run([match(old, 0.95), match(newer, 0.93)], [...GERMAN, '4/130']).certainty).toBe('sure');
  // Without the number the two cannot be told apart.
  expect(run([match(old, 0.95), match(newer, 0.93)], GERMAN).certainty).toBe('unsure');
});

test('a number outside the window cannot lift a card that looks different', () => {
  const result = run([match(german, 0.95), match(other, 0.86)], [...GERMAN, '125/197']);
  expect(keys(result)[0]).toBe(german.key);
  expect(result.certainty).toBe('unsure');
});

test('a card newer than the fingerprints is not proposed as its Japanese twin with confidence', () => {
  // Another total: the photo shows a German card that the catalogue does not know at all.
  const twin = run([match(japanese, 0.94), match(other, 0.7)], [...GERMAN, '014/090']);
  expect(twin.certainty).toBe('unsure');
  // The same number, but German words.
  expect(run([match(japanese, 0.94), match(other, 0.7)], [...GERMAN, '012/080']).certainty).toBe('unsure');
  // Nearly the same number is another one, when it was read completely.
  expect(run([match(english, 0.94), match(other, 0.7)], ['weakness', 'retreat', '012/080']).certainty).toBe('unsure');
  // Only the number contradicts.
  expect(run([match(english, 0.94), match(other, 0.7)], ['weakness', 'retreat', '014/090']).certainty).toBe('unsure');
});

test('finds the print in the language of the words through the catalogue', () => {
  const asked: unknown[] = [];
  const result = run([match(japanese, 0.94), match(other, 0.7)], [...GERMAN, '012/088'], {
    sameCard: (print, _similarity, langs) => {
      asked.push([print.key, langs]);
      return print === japanese ? [match(german, 0.94)] : [];
    },
  });
  expect(asked[0]).toEqual([japanese.key, ['de']]);
  expect(keys(result)[0]).toBe(german.key);
  expect(result.certainty).toBe('sure');
});

test('a bad reference picture in the language of the words does not matter', () => {
  const result = run([match(english, 0.96), match(german, 0.84), match(other, 0.7)], [...GERMAN, '012/088']);
  expect(result).toMatchObject({ certainty: 'sure', lang: 'de' });
  expect(result.candidates[0]).toMatchObject({ printKey: german.key, similarity: 0.96, numberFits: true });
});

test('reads the number at the end of a longer line', () => {
  const base = card('german/base-set', 'de', '58/102', 'g3');
  const line = 'Illus. Erika Muster ©1999-2000 Wizards. 58/102';
  expect(run([match(base, 0.94)], [...GERMAN, line]).certainty).toBe('sure');
});

test('words beat the look of the script, the look beats the preferred language', () => {
  const words = run([match(korean, 0.95), match(german, 0.9), match(japanese, 0.9)], [...GERMAN, '012/088']);
  expect(words.lang).toBe('de');
  expect(keys(words)[0]).toBe(german.key);
  const look = run([match(korean, 0.95), match(german, 0.9), match(japanese, 0.9)], ['012/080']);
  expect(look.lang).toBe('ko');
  expect(keys(look)[0]).toBe(korean.key);
});

test('without any sign of the language the preferred one is proposed, but not with confidence', () => {
  const result = run([match(english, 0.95), match(german, 0.94)], ['012/088']);
  expect(result.lang).toBeNull();
  expect(keys(result)).toEqual([german.key]);
  expect(result.certainty).toBe('unsure');
  expect(keys(run([match(english, 0.95), match(german, 0.94)], ['012/088'], { preferredLang: 'fr' }))).toEqual([
    english.key,
  ]);
});

test('without any sign of the language the preferred one also decides between look-alikes', () => {
  const thai = card('thai/vstar-universe', 'th', '226/172', 'g1');
  expect(keys(run([match(thai, 0.946), match(german, 0.944)], []))[0]).toBe(german.key);
  expect(keys(run([match(thai, 0.946), match(german, 0.944)], [], { preferredLang: undefined }))[0]).toBe(thai.key);
});

test('names the variant whose picture fits, once per print', () => {
  const result = run([match(german, 0.95, 'reverse-holo'), match(german, 0.91)], [...GERMAN, '012/088']);
  expect(result.candidates).toHaveLength(1);
  expect(result.candidates[0]).toMatchObject({ variantKey: 'reverse-holo', similarity: 0.95 });
});

test('too little similarity is never sure', () => {
  expect(run([match(german, 0.87)], [...GERMAN, '012/088']).certainty).toBe('unsure');
});

test('a reprint loses against the original when both fit', () => {
  const original = card('english/base-set', 'en', '58/102', 'g5');
  const copy = card('english/world-championship-decks', 'en', '58/102', 'g5', { reprint: true });
  const result = run([match(copy, 0.95), match(original, 0.94)], ['weakness', 'retreat', '58/102']);
  expect(keys(result)[0]).toBe(original.key);
  expect(result.certainty).toBe('unsure');
});

test('gives at most twelve candidates and nothing for no match', () => {
  const many = Array.from({ length: 30 }, (_, i) =>
    match(card(`english/set-${i}`, 'en', `${i}/200`, null), 0.9 - i / 1000),
  );
  expect(run(many, []).candidates).toHaveLength(12);
  expect(run([], [])).toEqual({ certainty: 'none', lang: null, candidates: [] });
});

const cyber = (run: string, number: string): Print => ({
  key: `cyberpunk/MS01-WNC/${run}/${number}`,
  game: 'cyberpunk',
  langs: run === 'retail' ? ['en', 'fr'] : ['en'],
  number,
  group: 'johnny',
  setNames: [run],
  image: null,
  reprint: false,
});
const retail = cyber('retail', '011');
const beta = cyber('beta', 'β011');
const runCyber = (matches: Match[], lines: string[], more: Partial<Parameters<typeof decide>[0]> = {}) =>
  run(matches, lines, { game: cyberpunk, preferredLang: 'en', ...more });

test('a game whose text does not tell the language only needs picture and number', () => {
  const matches = [match(retail, 0.95), match(beta, 0.949)];
  const result = runCyber(matches, ['UNIT', '8011']);
  expect(result).toMatchObject({ certainty: 'sure', lang: null });
  expect(keys(result)[0]).toBe(beta.key);
  expect(runCyber(matches, ['UNIT']).certainty).toBe('unsure');
});

test('a number with an 8 that was read as 0 decides the order, but not more', () => {
  const matches = [match(cyber('retail', '098'), 0.95), match(cyber('beta', 'β098'), 0.949)];
  const result = runCyber(matches, ['PROGRAM', '0090']);
  expect(keys(result)).toEqual(['cyberpunk/MS01-WNC/beta/β098', 'cyberpunk/MS01-WNC/retail/098']);
  expect(result.candidates[0]!.numberFits).toBe(false);
  expect(result.certainty).toBe('unsure');
});

test('finds a print run whose picture has no fingerprint yet by its number', () => {
  const result = runCyber([match(retail, 0.95)], ['UNIT', '8011'], { sameCard: () => [match(beta, 0.95)] });
  expect(keys(result)).toEqual([beta.key, retail.key]);
  expect(result.certainty).toBe('sure');
});

test('a number without a total contradicts too, if the game has such a number', () => {
  const lines = ['UNIT', '020'];
  expect(runCyber([match(retail, 0.95)], lines, { numbers: () => ['011', '020'] }).certainty).toBe('unsure');
  expect(runCyber([match(retail, 0.95)], ['UNIT'], { numbers: () => ['011', '020'] }).certainty).toBe('sure');
});
