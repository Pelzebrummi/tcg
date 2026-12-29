import { expect, test } from 'vitest';
import characters from '../fonts/characters.json' with { type: 'json' };
import { type FontId, runsOf, UNKNOWN } from './fonts.ts';

const printed = (text: string, lang: string | null = null) =>
  runsOf(text, 'text', lang)
    .map((run) => run.text)
    .join('');

test('every character of the catalogue can be printed, in the font of its language', () => {
  const others: string[] = [];
  for (const [lang, all] of Object.entries(characters)) {
    expect(printed(all, lang), lang).not.toContain(UNKNOWN);
    const own: FontId[] = lang === 'western' ? ['text', 'ja'] : ['text', lang as FontId];
    others.push(...runsOf(all, 'text', lang).flatMap(({ font, text }) => (own.includes(font) ? [] : [lang, text])));
  }
  // Symbols the Thai font does not have, and two Japanese characters that found their way into Chinese names.
  expect(others).toEqual(['th', '◇♀♂【】', 'zh-Hant', '呐', 'zh-Hant', '撃']);
});

test('a line is split into as few parts as possible', () => {
  expect(runsOf('Glurak ex (リザードンex)', 'text', 'ja')).toEqual([
    { font: 'text', text: 'Glurak ex (' },
    { font: 'ja', text: 'リザードン' },
    { font: 'text', text: 'ex)' },
  ]);
  expect(runsOf('Ordnung ★', 'label', null)).toEqual([
    { font: 'label', text: 'Ordnung ' },
    { font: 'ja', text: '★' },
  ]);
  expect(runsOf('直', 'text', 'zh-Hans')).toEqual([{ font: 'zh-Hans', text: '直' }]);
  expect(runsOf('直', 'text', 'de')).toEqual([{ font: 'ja', text: '直' }]);
});

test('unknown characters become one visible mark each, invisible ones disappear', () => {
  expect(printed('Geschenk 🎂 von Ömer')).toBe(`Geschenk ${UNKNOWN} von Ömer`);
  expect(printed('👨‍👩‍👧 und 🇩🇪')).toBe(`${UNKNOWN} und ${UNKNOWN}`);
  expect(printed('سلام')).toBe(UNKNOWN.repeat(4));
  expect(printed('a\u200bb\u00adc\ufeffd♀\ufe0f')).toBe('abcd♀');
  expect(printed('1\u00a0€\tund\r\nmehr')).toBe('1\u00a0€ und mehr');
});

test('accents typed separately are printed like the others', () => {
  expect(printed('Poke\u0301mon U\u0308')).toBe('Pokémon Ü');
  expect(printed('ท\u0e35\u0e48น\u0e35\u0e48', 'th')).toBe('ที่นี่');
  expect(printed('か\u3099')).toBe('が');
});
