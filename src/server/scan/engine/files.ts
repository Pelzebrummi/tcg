import { existsSync } from 'node:fs';
import path from 'node:path';

/** What the engine needs in the models folder. Built by tools/scan-data/build.ts and downloaded by the app. */
export const MODEL_FILES = ['gallery.bin', 'matcher.onnx', 'det.onnx', 'rec.onnx', 'chars.json'] as const;

/** manifest.json next to the files. */
export interface Manifest {
  format: 1;
  date: string;
  files: { name: string; size: number; sha256: string }[];
}
export const manifestIn = (dir: string): string => path.join(dir, 'manifest.json');

export const modelsPresent = (dir: string): boolean => MODEL_FILES.every((name) => existsSync(path.join(dir, name)));
