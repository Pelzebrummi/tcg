import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Tensor } from 'onnxruntime-node';
import type { Photo } from './photo.ts';
import { openSession } from './session.ts';
import { findBoxes } from './text-boxes.ts';
import { cutLine, decode, LINE_HEIGHT } from './text-line.ts';

/** Lines of text in a picture whose sides are multiples of 32. */
export type TextReader = (picture: Photo) => Promise<string[]>;

const MEAN = [0.485, 0.456, 0.406];
const DEVIATION = [0.229, 0.224, 0.225];
/** Below this the reader is guessing. */
const LEGIBLE = 0.3;

/** The finder was trained on blue, green, red with the averages of red, green, blue. */
const finderInput = ({ data, width, height }: Photo): Tensor => {
  const plane = width * height;
  const values = new Float32Array(3 * plane);
  for (let channel = 0; channel < 3; channel++) {
    const mean = MEAN[channel]! * 255;
    const scale = 1 / (DEVIATION[channel]! * 255);
    for (let i = 0; i < plane; i++) values[channel * plane + i] = (data[i * 3 + 2 - channel]! - mean) * scale;
  }
  return new Tensor('float32', values, [1, 3, height, width]);
};

export const createTextReader = async (dir: string, threads: number): Promise<TextReader> => {
  const characters = JSON.parse(readFileSync(path.join(dir, 'chars.json'), 'utf8')) as string[];
  const finder = await openSession(path.join(dir, 'det.onnx'), threads);
  const reader = await openSession(path.join(dir, 'rec.onnx'), threads);

  return async (picture) => {
    const { width, height } = picture;
    const map = (await finder.run({ x: finderInput(picture) })).fetch_name_0!.data as Float32Array;
    const lines: string[] = [];
    for (const box of findBoxes({ values: map, width, height })) {
      const line = cutLine(picture, box);
      const input = new Tensor('float32', line.values, [1, 3, LINE_HEIGHT, line.width]);
      const scores = (await reader.run({ x: input })).fetch_name_0!;
      const { text, confidence } = decode(scores.data as Float32Array, characters);
      scores.dispose();
      if (text.trim() && confidence >= LEGIBLE) lines.push(text);
    }
    return lines;
  };
};
