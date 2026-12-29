import { expect, test } from 'vitest';
import { attachment, fileName } from './file-name.ts';

const name = (title: string) => fileName(title, '2026-12-29', 'pdf');

test('the file is called after the report, in a way every system accepts', () => {
  expect(name('Wert nach Set')).toBe('Kartei Wert nach Set 2026-12-29.pdf');
  expect(name('Suche: „Glurak“ / 1. Edition?')).toBe('Kartei Suche „Glurak“ 1. Edition 2026-12-29.pdf');
  expect(name('a\\b/c:d*e?f"g<h>i|j\u0000k\nl\u202em')).toBe('Kartei a b c d e f g h i j k l m 2026-12-29.pdf');
  expect(name('../..')).toBe('Kartei .. .. 2026-12-29.pdf');
  expect(name('???')).toBe('Kartei 2026-12-29.pdf');
});

test('long titles are cut between two characters and leave the name valid', () => {
  for (const title of ['リザードン'.repeat(50), 'ä'.repeat(500), '👨‍👩‍👧'.repeat(50)]) {
    const long = name(title);
    expect(Buffer.byteLength(long)).toBeLessThanOrEqual(210);
    expect(long).toMatch(/^Kartei .+ 2026-12-29\.pdf$/u);
    expect(long.isWellFormed()).toBe(true);
    expect(title.startsWith(long.slice(7, -15))).toBe(true);
  }
  expect(name('👨‍👩‍👧'.repeat(50)).slice(7, -15)).toMatch(/^(👨‍👩‍👧)+$/u);
});

test('the header has the name twice: in plain letters and complete', () => {
  const header = attachment(name("Schöne Größe, Pokémon '(ムニキスゼロ)*"));
  expect(header).toBe(
    'attachment; filename="Kartei Schoene Groesse, Pokemon \'() 2026-12-29.pdf"; ' +
      "filename*=UTF-8''Kartei%20Sch%C3%B6ne%20Gr%C3%B6%C3%9Fe%2C%20Pok%C3%A9mon%20%27%28" +
      '%E3%83%A0%E3%83%8B%E3%82%AD%E3%82%B9%E3%82%BC%E3%83%AD%29%202026-12-29.pdf',
  );
  expect(header).toMatch(/^[\x20-\x7e]+$/);
  // Wide variants of quote and backslash become plain ones, which would end the name too early.
  expect(attachment('a＂b＼c.csv')).toMatch(/filename="abc.csv";/);
});
