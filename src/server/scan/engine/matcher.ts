import { type InferenceSession, Tensor } from 'onnxruntime-node';
import type { Region } from 'sharp';
import { DIM, quantise } from './fingerprint.ts';
import { cutOut, type Photo } from './photo.ts';
import { openSession } from './session.ts';

const SIDE = 224;
const MEAN = [0.485, 0.456, 0.406];
const DEVIATION = [0.229, 0.224, 0.225];

export interface Matcher {
  /** Fingerprints of square parts of the photo, computed in one go. */
  fingerprints(photo: Photo, squares: readonly Region[]): Promise<Int8Array[]>;
}

export const createMatcher = async (file: string, threads: number): Promise<Matcher> => {
  const session: InferenceSession = await openSession(file, threads);
  return {
    fingerprints: async (photo, squares) => {
      const parts = await Promise.all(squares.map((square) => cutOut(photo, square, SIDE, SIDE)));
      const plane = SIDE * SIDE;
      const input = new Float32Array(parts.length * 3 * plane);
      parts.forEach((part, n) => {
        for (let channel = 0; channel < 3; channel++) {
          const at = (n * 3 + channel) * plane;
          const mean = MEAN[channel]! * 255;
          const scale = 1 / (DEVIATION[channel]! * 255);
          for (let i = 0; i < plane; i++) input[at + i] = (part[i * 3 + channel]! - mean) * scale;
        }
      });
      const { out0 } = await session.run({ x: new Tensor('float32', input, [parts.length, 3, SIDE, SIDE]) });
      const vectors = out0!.data as Float32Array;
      return parts.map((_, n) => quantise(vectors, n * DIM));
    },
  };
};
