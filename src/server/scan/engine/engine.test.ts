import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { importCatalog } from '../../db/catalog-writer.ts';
import { openCatalogDb } from '../../db/open.ts';
import { type Engine, openEngine } from './engine.ts';
import { DIM } from './fingerprint.ts';
import { appendExtra, writeGallery } from './gallery.ts';
import { PhotoError } from './photo.ts';

/** Folder with the files made by tools/scan-data/build.ts. They are too large for the repository. */
const MODELS = process.env.KARTEI_TEST_MODELS;

const PREFERRED = { pokemon: 'de' };
const WIDTH = 600;
const HEIGHT = 838;

interface Drawn {
  id: string;
  colour: string;
  shape: string;
  words: string;
  number: string;
}
const GERMAN = 'Schwäche   Resistenz   Rückzug';
const ENGLISH = 'weakness   resistance   retreat';
const SUN = '<circle cx="300" cy="260" r="120" fill="#ffd32a"/><path d="M60 420 L300 200 L540 420Z" fill="#c0392b"/>';
const SEA =
  '<path d="M40 330 Q170 200 300 330 T560 330 V440 H40Z" fill="#1e6fd9"/><rect x="250" y="120" width="60" height="200" fill="#8e5a2b"/>';
const CARDS: Drawn[] = [
  { id: 'sun-de', colour: '#e67e22', shape: SUN, words: GERMAN, number: '012/088' },
  { id: 'sun-en', colour: '#e67e22', shape: SUN, words: ENGLISH, number: '012/088' },
  { id: 'sun-old', colour: '#e67e22', shape: SUN, words: GERMAN, number: '045/102' },
  { id: 'sea-de', colour: '#3498db', shape: SEA, words: GERMAN, number: '050/088' },
];

const draw = ({ colour, shape, words, number }: Drawn): Promise<Buffer> =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" font-family="sans-serif">
      <rect width="100%" height="100%" fill="#f4d34b"/>
      <rect x="25" y="25" width="550" height="788" fill="${colour}"/>
      <rect x="40" y="90" width="520" height="350" fill="#ecf0f1"/>${shape}
      <text x="45" y="75" font-size="40">Erfunden</text>
      <text x="45" y="520" font-size="36">Donnerblitz   90</text>
      <text x="45" y="730" font-size="24">${words}</text>
      <text x="45" y="790" font-size="28">${number}</text></svg>`),
  )
    .png()
    .toBuffer();

/** The card lying on a table, as a phone would take it. */
const onTable = async (card: Drawn): Promise<Sharp> => {
  const table = sharp({ create: { width: 1000, height: 1340, channels: 3, background: '#5d4a3a' } });
  const photo = await table
    .composite([{ input: await draw(card), left: 200, top: 251 }])
    .png()
    .toBuffer();
  return sharp(photo).modulate({ brightness: 0.92 }).blur(0.6);
};

describe.skipIf(!MODELS)('with the real models', () => {
  let dir: string;
  let engine: Engine;
  const file = (name: string) => path.join(dir, name);
  const recognise = async (name: string, picture: Sharp) => {
    await picture.toFile(file(name));
    return engine.recognise(file(name), PREFERRED);
  };

  beforeAll(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'kartei-engine-'));
    for (const name of ['matcher.onnx', 'det.onnx', 'rec.onnx', 'chars.json'])
      copyFileSync(path.join(MODELS!, name), file(name));
    const db = openCatalogDb(file('catalog.db'));
    await importCatalog(db, 'pokemon', 1, async (out) => {
      const set = (key: string, lang: string, name: string) => out.set({ key: `pokemon/${key}`, lang, name });
      set('de/new', 'de', 'Neu');
      set('en/new', 'en', 'Neu');
      set('de/old', 'de', 'Alt');
      const print = (setKey: string, card: Drawn, group: string) =>
        out.print({
          key: `pokemon/${setKey}/${card.id}`,
          setKey: `pokemon/${setKey}`,
          langs: [setKey.slice(0, 2)],
          name: 'Erfunden',
          number: card.number,
          image: card.id,
          group,
          variants: [{ key: 'holo', label: 'Holo' }],
        });
      print('de/new', CARDS[0]!, 'sun');
      print('en/new', CARDS[1]!, 'sun');
      print('de/old', CARDS[2]!, 'sun');
      print('de/new', CARDS[3]!, 'sea');
    });
    db.close();

    const setup = { models: dir, catalogDb: file('catalog.db') };
    writeGallery(dir, { date: '2026-12-29', model: 'none' }, [{ image: 'nothing', vector: new Int8Array(DIM) }]);
    const empty = await openEngine(setup, 2);
    const items = await Promise.all(
      CARDS.map(async (card) => {
        writeFileSync(file(`${card.id}.png`), await draw(card));
        return { image: card.id, vector: await empty.fingerprint(file(`${card.id}.png`)) };
      }),
    );
    empty.close();
    writeGallery(dir, { date: '2026-12-29', model: 'none' }, items.slice(0, 3));
    appendExtra(dir, items.slice(3));
    engine = await openEngine(setup, 2);
  }, 60_000);
  afterAll(() => {
    engine.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  test('tells print run and language of the same picture apart', async () => {
    for (const [card, lang, key] of [
      [CARDS[0]!, 'de', 'pokemon/de/new/sun-de'],
      [CARDS[1]!, 'en', 'pokemon/en/new/sun-en'],
      [CARDS[2]!, 'de', 'pokemon/de/old/sun-old'],
      // Its fingerprint is in the second file.
      [CARDS[3]!, 'de', 'pokemon/de/new/sea-de'],
    ] as const) {
      const result = await recognise('photo.jpg', (await onTable(card)).jpeg());
      expect(result).toMatchObject({ certainty: 'sure', lang });
      expect(result.candidates[0]).toMatchObject({ printKey: key, variantKey: null });
      // Only a number that was read lifts the score above 1.
      expect(result.candidates[0]!.score).toBeGreaterThan(1);
    }
  }, 60_000);

  test('finds a card in every turn, with or without a note of the camera', async () => {
    for (const turn of [90, 180, 270]) {
      const result = await recognise('turned.jpg', (await onTable(CARDS[0]!)).rotate(turn).jpeg());
      expect(result.candidates[0]?.printKey, `turned by ${turn}`).toBe('pokemon/de/new/sun-de');
    }
    const upright = await (await onTable(CARDS[0]!)).rotate(270).toBuffer();
    const noted = await recognise('noted.jpg', sharp(upright).withMetadata({ orientation: 6 }).jpeg());
    expect(noted).toMatchObject({ certainty: 'sure' });
  }, 60_000);

  test('copes with grayscale and printer colours', async () => {
    const gray = await recognise('gray.jpg', (await onTable(CARDS[3]!)).grayscale().jpeg());
    expect(gray.candidates[0]?.printKey).toBe('pokemon/de/new/sea-de');
    const cmyk = await recognise('cmyk.jpg', (await onTable(CARDS[3]!)).toColourspace('cmyk').jpeg());
    expect(cmyk.candidates[0]?.printKey).toBe('pokemon/de/new/sea-de');
  }, 60_000);

  test('is never sure about a picture without a card', async () => {
    const plain = (width: number, height: number, background: string) =>
      sharp({ create: { width, height, channels: 3, background } });
    const pictures = {
      'pixel.png': plain(1, 1, '#ffffff'),
      'line.png': plain(3000, 1, '#808080'),
      'black.jpg': plain(1200, 1600, '#000000'),
      'panorama.jpg': plain(8000, 900, '#3a6ea5'),
    };
    for (const [name, picture] of Object.entries(pictures))
      expect((await recognise(name, picture)).certainty, name).not.toBe('sure');
  }, 60_000);

  test('says so when the file is no photo', async () => {
    writeFileSync(file('broken.jpg'), 'not a picture');
    await expect(engine.recognise(file('broken.jpg'), PREFERRED)).rejects.toThrow(PhotoError);
    const whole = await (await onTable(CARDS[0]!)).jpeg().toBuffer();
    writeFileSync(file('cut.jpg'), whole.subarray(0, whole.length / 3));
    await expect(engine.recognise(file('cut.jpg'), PREFERRED)).rejects.toThrow(PhotoError);
    await expect(engine.recognise(file('missing.jpg'), PREFERRED)).rejects.toThrow(PhotoError);
  });
});
