/**
 * Builds the files the app downloads for recognising cards. Run by hand when the sources have changed:
 *
 *   node tools/scan-data/build.ts --index <folder> --matcher <matcher.onnx> --text <folder> --licences <folder>
 *     --extra <folder> --out <folder>
 *
 * --index     copy of https://huggingface.co/cardcorpus/pokemon-card-scanner (SHA256SUMS and index/)
 * --matcher   its matcher as ONNX, see export_matcher.py
 * --text      PP-OCRv6 small from https://huggingface.co/PaddlePaddle: det.onnx, rec.onnx and rec.yml
 *             (inference.yml of the reading model)
 * --licences  texts that must be passed on with the models: DINOv3 License, Apache-2.0, NOTICE of the index
 * --extra     folder "models" of an app that uses the same matcher. The fingerprints it has computed for pictures the
 *             index does not have, among them all of Cyberpunk, are added, so that no other app has to.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { type Manifest, MODEL_FILES } from '../../src/server/scan/engine/files.ts';
import { DIM, quantise } from '../../src/server/scan/engine/fingerprint.ts';
import { type Fingerprint, readExtra, writeGallery } from '../../src/server/scan/engine/gallery.ts';
import { halfFloats, readCharacters } from './sources.ts';

const { values } = parseArgs({
  options: {
    index: { type: 'string' },
    matcher: { type: 'string' },
    text: { type: 'string' },
    licences: { type: 'string' },
    extra: { type: 'string' },
    out: { type: 'string' },
  },
});
const option = (name: keyof typeof values): string => {
  const value = values[name];
  if (!value) throw new Error(`--${name} is missing, see the top of this file`);
  return value;
};
const source = option('index');
const matcher = option('matcher');
const text = option('text');
const licences = option('licences');
const extra = option('extra');
const out = option('out');

const ABOUT = `Kartei: files for recognising cards

gallery.bin   Fingerprints of card pictures from the CardCorpus Scanner index by CardCorpus, https://cardcorpus.com
              CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
              Changed: reduced to 8 bits per value, second views left out, new file format. Fingerprints of newer
              pictures and of the Cyberpunk TCG added by Kartei. The file contains no pictures.
matcher.onnx  Card matcher of the CardCorpus Scanner, a fine-tune of DINOv3 ViT-S/16, DINOv3 License. Built with DINOv3.
              Changed: converted to ONNX.
det.onnx, rec.onnx, chars.json
              PP-OCRv6 small by the PaddlePaddle Authors, Apache License 2.0. Changed: character list as JSON.
`;

const sha256 = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex');

/** The index is replaced almost daily, so a copy may hold files of two different days. */
const expected = new Map(
  readFileSync(path.join(source, 'SHA256SUMS'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => [line.slice(66).trim(), line.slice(0, 64)]),
);
const indexFile = (name: string): string => {
  const file = path.join(source, 'index', name);
  if (sha256(file) !== expected.get(`index/${name}`)) throw new Error(`index/${name} does not match SHA256SUMS`);
  return file;
};

const readIndex = (): Fingerprint[] => {
  const rows = JSON.parse(readFileSync(indexFile('rows.json'), 'utf8')) as string[];
  const vectors = halfFloats(readFileSync(indexFile('embeddings.npy')), rows.length, DIM);
  // Rows named view-... are further pictures of cards that have a row of their own. On 257 photos one of them was ahead
  // of all other rows 12 times, by at most 0.003, and a third of them stand for several look-alike prints at once.
  return rows.flatMap((image, row) => (image.startsWith('view-') ? [] : [{ image, vector: quantise(vectors(row)) }]));
};

mkdirSync(out, { recursive: true });
copyFileSync(matcher, path.join(out, 'matcher.onnx'));
copyFileSync(path.join(text, 'det.onnx'), path.join(out, 'det.onnx'));
copyFileSync(path.join(text, 'rec.onnx'), path.join(out, 'rec.onnx'));
writeFileSync(
  path.join(out, 'chars.json'),
  JSON.stringify(readCharacters(readFileSync(path.join(text, 'rec.yml'), 'utf8'))),
);
writeFileSync(
  path.join(out, 'licences.txt'),
  [
    ABOUT,
    ...readdirSync(licences)
      .sort()
      .map((name) => `==== ${name} ====\n\n${readFileSync(path.join(licences, name), 'utf8').trim()}\n`),
  ].join('\n\n'),
);

const { built } = JSON.parse(readFileSync(indexFile('release.json'), 'utf8')) as { built: string };
const model = sha256(matcher).slice(0, 16);
const items = readIndex();
const known = new Set(items.map(({ image }) => image));
const added = readExtra(extra, model).items.filter(({ image }) => !known.has(image));
items.push(...added);
writeGallery(out, { date: built, model }, items);

const manifest: Manifest = {
  format: 1,
  date: built,
  files: [...MODEL_FILES, 'licences.txt'].map((name) => {
    const file = path.join(out, name);
    return { name, size: statSync(file).size, sha256: sha256(file) };
  }),
};
writeFileSync(path.join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`${items.length} pictures of ${built}, ${added.length} of them added`);
for (const file of manifest.files) console.log(`${file.name}  ${(file.size / 1e6).toFixed(1)} MB  ${file.sha256}`);
