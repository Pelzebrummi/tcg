import { inflateSync } from 'node:zlib';

// Reads the text back out of a PDF that pdfkit made. Only for tests, not imported by the app.

export interface PrintedText {
  text: string;
  /** In points. y is the baseline, counted from the top of the page. */
  x: number;
  y: number;
  width: number;
  size: number;
  font: string;
  /** Characters without a glyph, which a reader would see as empty boxes. */
  missing: number;
}

export interface PrintedPage {
  width: number;
  height: number;
  texts: PrintedText[];
}

interface PdfFont {
  name: string;
  /** Text and width of every glyph in the file. */
  unicode: string[];
  widths: number[];
}

const readUnicode = (map: string): string[] => {
  const unicode: string[] = [];
  for (const [, start, list] of map.matchAll(/<(\w+)> <\w+> \[(.*?)\]/g)) {
    let glyph = Number.parseInt(start!, 16);
    for (const [, hex] of list!.matchAll(/<([\w ]*)>/g))
      unicode[glyph++] = Buffer.from(hex!.replaceAll(' ', ''), 'hex').swap16().toString('utf16le');
  }
  return unicode;
};

const readTexts = (content: string, fonts: Record<string, PdfFont>, height: number): PrintedText[] =>
  [...content.matchAll(/BT\n([\s\S]*?)ET/g)].map(([, block]) => {
    const [, x, y] = /1 0 0 1 ([\d.-]+) ([\d.-]+) Tm/.exec(block!)!;
    const [, id, size] = /\/(F\d+) ([\d.]+) Tf/.exec(block!)!;
    const font = fonts[id!]!;
    const glyphs: number[] = [];
    let width = 0;
    for (const [, hex, back] of block!.matchAll(/<(\w+)> ([\d.-]+)/g)) {
      const part = hex!.match(/.{4}/g)!.map((glyph) => Number.parseInt(glyph, 16));
      width += part.reduce((sum, glyph) => sum + font.widths[glyph]!, 0) - Number(back);
      glyphs.push(...part);
    }
    return {
      text: glyphs.map((glyph) => font.unicode[glyph]).join(''),
      x: Number(x),
      y: height - Number(y),
      width: (width * Number(size)) / 1000,
      size: Number(size),
      font: font.name,
      missing: glyphs.filter((glyph) => glyph === 0).length,
    };
  });

export const readPdf = (file: Buffer): PrintedPage[] => {
  const objects = new Map<string, { data: string; stream: () => string }>();
  const source = file.toString('latin1');
  for (const { 0: all, 1: id, 2: data, index } of source.matchAll(/\n(\d+) 0 obj\n([\s\S]*?)(?=stream\n|endobj)/g)) {
    const start = index + all.length + 'stream\n'.length;
    const length = Number(/\/Length (\d+)/.exec(data!)?.[1]);
    objects.set(id!, {
      data: data!,
      stream: () => inflateSync(file.subarray(start, start + length)).toString('latin1'),
    });
  }
  const at = (data: string, key: string) => objects.get(new RegExp(`/${key} \\[?(\\d+) 0 R`).exec(data)![1]!)!;
  const fonts = new Map<string, PdfFont>();
  const fontAt = (id: string): PdfFont => {
    let font = fonts.get(id);
    if (!font) {
      const { data } = objects.get(id)!;
      font = {
        name: /\+([\w-]+)/.exec(data)![1]!,
        unicode: readUnicode(at(data, 'ToUnicode').stream()),
        widths: /\/W \[0 \[(.*?)\]/.exec(at(data, 'DescendantFonts').data)![1]!.split(' ').map(Number),
      };
      fonts.set(id, font);
    }
    return font;
  };
  const pages = [...objects.values()].find(({ data }) => data.includes('/Type /Pages'))!.data;
  return [...pages.matchAll(/(\d+) 0 R/g)].map(([, id]) => {
    const { data } = objects.get(id!)!;
    const [, width, height] = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(data)!;
    const used = [...at(data, 'Resources').data.matchAll(/\/(F\d+) (\d+) 0 R/g)];
    return {
      width: Number(width),
      height: Number(height),
      texts: readTexts(
        at(data, 'Contents').stream(),
        Object.fromEntries(used.map(([, name, font]) => [name!, fontAt(font!)])),
        Number(height),
      ),
    };
  });
};

/** The text of a page line by line, with plain spaces and a tab between columns. */
export const linesOf = ({ texts }: PrintedPage): string[] => {
  const lines: { y: number; end: number; text: string }[] = [];
  for (const part of texts.toSorted((a, b) => Math.round(a.y * 10) - Math.round(b.y * 10) || a.x - b.x)) {
    const line = lines.at(-1);
    if (!line || Math.abs(line.y - part.y) > 0.1) {
      lines.push({ y: part.y, end: part.x + part.width, text: part.text });
      continue;
    }
    line.text += part.x - line.end > part.size ? `\t${part.text}` : part.text;
    line.end = part.x + part.width;
  }
  return lines.map(({ text }) => text.replaceAll('\u00a0', ' '));
};
