import { Tensor } from 'onnxruntime-node';
import { DIM } from './fingerprint.ts';
import type { Gallery } from './gallery.ts';
import { searchModel } from './search-model.ts';
import { openSession } from './session.ts';

/** Cosine similarity of every picture in the gallery, one list per query. */
export type Search = (queries: readonly Int8Array[]) => Promise<Float32Array[]>;

const length = (values: Int8Array): number => {
  let sum = 0;
  for (const value of values) sum += value * value;
  return Math.sqrt(sum);
};

export const createSearch = async (gallery: Gallery, threads: number): Promise<Search> => {
  const session = await openSession(searchModel(), threads);
  const pictures = new Tensor('uint8', gallery.vectors, [gallery.count, DIM]);
  // 1 / length per picture; 0 for an empty fingerprint.
  const inverse = new Float32Array(gallery.count);
  for (let row = 0, at = 0; row < gallery.count; row++) {
    let sum = 0;
    for (const end = at + DIM; at < end; at++) sum += (gallery.vectors[at]! - 128) ** 2;
    inverse[row] = sum > 0 ? 1 / Math.sqrt(sum) : 0;
  }

  return async (queries) => {
    const n = queries.length;
    const crops = new Uint8Array(DIM * n);
    queries.forEach((query, q) => {
      for (let i = 0; i < DIM; i++) crops[i * n + q] = query[i]! + 128;
    });
    const { scores } = await session.run({ gallery: pictures, crops: new Tensor('uint8', crops, [DIM, n]) });
    const products = scores!.data as Int32Array;
    const result = queries.map((query, q) => {
      const scale = 1 / (length(query) || 1);
      const similarities = new Float32Array(gallery.count);
      for (let row = 0; row < gallery.count; row++) similarities[row] = products[row * n + q]! * inverse[row]! * scale;
      return similarities;
    });
    scores!.dispose();
    return result;
  };
};
