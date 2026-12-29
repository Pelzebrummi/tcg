import type { Match } from './decide.ts';
import { WINDOW } from './decide.ts';
import type { Gallery } from './gallery.ts';
import type { Print, Prints } from './prints.ts';

/** Common paintings such as basic energies have hundreds of nearly equal pictures. */
const MOST_PICTURES = 500;
/**
 * Finishes look alike on a photo. For 76 photos the catalogue had a picture of another variant. It was ahead by at
 * least 0.02 six times, and only two of those cards were that variant.
 */
const VARIANT_LEAD = 0.05;

export const highest = (similarities: Float32Array): number => {
  let best = -1;
  for (const value of similarities) if (value > best) best = value;
  return best;
};

/** Prints whose pictures come close to the best one, best first. */
export const findMatches = (similarities: Float32Array, gallery: Gallery, prints: Prints): Match[] => {
  const limit = highest(similarities) - WINDOW;
  const rows: number[] = [];
  for (let row = 0; row < similarities.length; row++) if (similarities[row]! >= limit) rows.push(row);
  return rows
    .sort((a, b) => similarities[b]! - similarities[a]!)
    .slice(0, MOST_PICTURES)
    .flatMap((row) =>
      prints.withPicture(gallery.image(row)).map(({ print, variantKey }) => {
        const similarity = similarities[row]!;
        const usual = print.image === null ? null : gallery.rowOf(print.image);
        const special = usual !== null && similarity - similarities[usual]! >= VARIANT_LEAD;
        return { print, similarity, variantKey: special ? variantKey : null };
      }),
    );
};

/** The same card in the given or all languages. One without a fingerprint counts as similar as the print it was found through. */
export const findSameCard = (
  print: Print,
  similarity: number,
  langs: readonly string[] | null,
  { similarities, gallery, prints }: { similarities: Float32Array; gallery: Gallery; prints: Prints },
): Match[] =>
  print.group === null
    ? []
    : prints.sameCard(print.group, print.game, langs).map((other) => {
        const row = other.image === null ? null : gallery.rowOf(other.image);
        return { print: other, variantKey: null, similarity: row === null ? similarity : similarities[row]! };
      });
