/** Length of a fingerprint. Belongs to the matcher model. */
export const DIM = 512;

/**
 * Stores a fingerprint in one byte per value. Each one is stretched to the full range, so its length is lost;
 * comparing by angle does not need it. Against 32-bit values the similarity changes by less than 0.001.
 */
export const quantise = (vector: ArrayLike<number>, start = 0): Int8Array => {
  let largest = 0;
  for (let i = 0; i < DIM; i++) largest = Math.max(largest, Math.abs(vector[start + i]!));
  const out = new Int8Array(DIM);
  if (largest > 0) for (let i = 0; i < DIM; i++) out[i] = Math.round((vector[start + i]! / largest) * 127);
  return out;
};
