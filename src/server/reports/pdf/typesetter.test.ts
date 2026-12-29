import PDFDocument from 'pdfkit';
import { expect, test } from 'vitest';
import { UNKNOWN } from './fonts.ts';
import { readPdf } from './testing.ts';
import { createTypesetter, type Style } from './typesetter.ts';

const text: Style = { face: 'text', size: 10, color: '#000000' };
const label: Style = { ...text, face: 'label' };

const open = () => new PDFDocument({ size: 'A4', margin: 0, compress: true });
const finish = async (doc: PDFKit.PDFDocument) => {
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const end = new Promise((resolve) => doc.on('end', resolve));
  doc.end();
  await end;
  return readPdf(Buffer.concat(chunks));
};

test('lines end between words, after hyphens and in scripts without spaces', () => {
  const { wrap, width } = createTypesetter(open());
  const lines = (line: string, example: string, lang?: string) =>
    wrap(line, text, width(example, text, lang) + 1, lang);
  expect(lines('Special Illustration Rare', 'Illustration')).toEqual(['Special', 'Illustration', 'Rare']);
  expect(lines('Basis-Pflanzen-Energie', 'Basis-Pflanzen')).toEqual(['Basis-', 'Pflanzen-', 'Energie']);
  expect(lines('Wert -5 oder 1.234,50\u00a0€', '1.234,50\u00a0€')).toEqual(['Wert -5', 'oder', '1.234,50\u00a0€']);
  expect(lines('Karte 012/088', '012/088')).toEqual(['Karte', '012/088']);
  // A name in two parts is divided between them, and the dot stays in the first line.
  expect(lines('コライドン・ミライドン', 'コライドン・', 'ja')).toEqual(['コライドン・', 'ミライドン']);
  // No closing bracket or long vowel mark at the start of a line, no opening bracket at the end.
  for (const [name, lang] of [
    ['ポケモンカードジム「スーパーボール」のカード', 'ja'],
    ['ลิซาร์ดอนและปิกาจูในประเทศไทย', 'th'],
    ['火箭队的超级喷火龙（特别版）收藏卡', 'zh-Hans'],
  ] as const) {
    const parts = wrap(name, text, 75, lang);
    expect(parts.length, name).toBeGreaterThan(1);
    expect(parts.join('')).toBe(name);
    for (const part of parts) {
      expect(width(part, text, lang)).toBeLessThanOrEqual(75);
      expect(part).not.toMatch(/^[ー」）、]|[「（]$/);
    }
  }
});

test('nothing gets lost, however narrow the column is', () => {
  const { wrap, width, longestWord } = createTypesetter(open());
  const note = 'Donaudampfschifffahrtsgesellschaftskapitän\nリザードン https://example.com/a-very-long-address';
  const lines = wrap(note, text, 40);
  expect(lines.join('').replaceAll(' ', '')).toBe(note.replaceAll(/\s/g, ''));
  for (const line of lines) expect(width(line, text)).toBeLessThanOrEqual(40);
  expect(wrap('Wort', text, 0.1)).toEqual(['W', 'o', 'r', 't']);
  // A width that went through a few calculations is still the same width.
  expect(wrap('Edition', text, ((width('Edition', text) * 0.93) / 0.93) * (1 - 1e-12))).toEqual(['Edition']);
  expect(wrap('', text, 40)).toEqual(['']);
  expect(longestWord('Special Illustration Rare', text)).toBe(width('Illustration', text));
});

test('a line in several scripts is printed completely and as wide as it was measured', async () => {
  const doc = open();
  const { write, width } = createTypesetter(doc);
  const samples: [string, string | null][] = [
    ['Glurak ex (リザードンex)', 'ja'],
    ['모크나이퍼 ex 니힐제로', 'ko'],
    ['喷火龙 VMAX', 'zh-Hans'],
    ['噴火龍 VMAX', 'zh-Hant'],
    ['ลิซาร์ดอน ex ที่นี่', 'th'],
    ['Geschenk 🎂 für Zoë', null],
  ];
  for (const [i, [line, lang]] of samples.entries()) {
    write(line, 50, 50 + 40 * i, text, lang);
    write(line, 50, 70 + 40 * i, label, lang);
  }
  const [page] = await finish(doc);
  expect(page!.texts.reduce((sum, part) => sum + part.missing, 0)).toBe(0);
  for (const [i, [line, lang]] of samples.entries()) {
    for (const [y, style] of [
      [50 + 40 * i, text],
      [70 + 40 * i, label],
    ] as const) {
      const parts = page!.texts.filter((part) => Math.abs(part.y - y) < 0.1);
      expect(parts.map((part) => part.text).join('')).toBe(line.replace('🎂', UNKNOWN));
      expect(parts.at(-1)!.x + parts.at(-1)!.width - 50).toBeCloseTo(width(line, style, lang), 1);
    }
  }
});
