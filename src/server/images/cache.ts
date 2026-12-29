import type { ImageWidth } from '#games/types.ts';
import type { AppContext } from '../context.ts';
import { notFound } from '../http.ts';

export interface CachedImage {
  file: string;
  /** For example image/avif. */
  type: string;
}

/** A card picture from the cache, fetched from the module's source on first use. */
export const getImage = async (
  _ctx: Pick<AppContext, 'games' | 'net' | 'paths'>,
  _game: string,
  _width: ImageWidth,
  _ref: string,
): Promise<CachedImage> => {
  throw notFound('Kein Bild vorhanden.');
};

/** Removes the pictures that were not used for the longest time until the cache is below the limit. */
export const pruneImages = async (_dir: string, _maxBytes: number): Promise<void> => {};
