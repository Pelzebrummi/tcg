import path from 'node:path';
import sharp from 'sharp';
import { gameById } from '#games/index.ts';
import type { Recognition } from '../types.ts';
import { type Crop, crops, numberArea, squareOf } from './crops.ts';
import { decide, NUMBER_BONUS } from './decide.ts';
import { loadGallery } from './gallery.ts';
import { findMatches, findSameCard, highest } from './match.ts';
import { createMatcher } from './matcher.ts';
import { openPhoto, type Photo, type Turn, textPicture, turned } from './photo.ts';
import { openPrints } from './prints.ts';
import { createSearch } from './search.ts';
import { createTextReader } from './text-reader.ts';

export interface Engine {
  recognise(photo: string, preferredLang: Record<string, string>): Promise<Recognition>;
  /** Fingerprint of a picture that shows nothing but an upright card. */
  fingerprint(picture: string): Promise<Int8Array>;
  close(): void;
}

/**
 * Even upside down a photo looks up to 0.95 similar to some card. Measured on 470 photos: 7 of 1410 wrong turns
 * were above this limit, and 364 of the upright photos, which need no second look.
 */
const CLEARLY_UPRIGHT = 0.93;
/** Below this the photo shows no card of a known game. */
const NOTHING = 0.75;
const OTHER_TURNS: Turn[] = [90, 180, 270];
const NOT_FOUND: Recognition = { certainty: 'none', lang: null, candidates: [] };

/** The photo in one turn with the crop that fits a card best. */
interface View {
  photo: Photo;
  card: Crop;
  /** How similar each picture of the gallery is to that crop. */
  similarities: Float32Array;
  similarity: number;
}

export const openEngine = async (
  { models, catalogDb }: { models: string; catalogDb: string },
  threads: number,
): Promise<Engine> => {
  sharp.concurrency(threads);
  sharp.cache(false);
  const gallery = loadGallery(models);
  const prints = openPrints(catalogDb);
  const [matcher, search, readText] = await Promise.all([
    createMatcher(path.join(models, 'matcher.onnx'), threads),
    createSearch(gallery, threads),
    createTextReader(models, threads),
  ]);

  const view = async (photo: Photo): Promise<View> => {
    const cards = crops(photo.width, photo.height);
    const squares = cards.map((card) => squareOf(card, photo.width, photo.height));
    const found = await search(await matcher.fingerprints(photo, squares));
    return found
      .map((similarities, i) => ({ photo, card: cards[i]!, similarities, similarity: highest(similarities) }))
      .reduce((best, next) => (next.similarity > best.similarity ? next : best));
  };

  const identify = async (
    { photo, card, similarities }: View,
    preferredLang: Record<string, string>,
  ): Promise<Recognition> => {
    const matches = findMatches(similarities, gallery, prints);
    const game = matches[0] && gameById(matches[0].print.game);
    if (!game) return NOT_FOUND;
    const { region } = game.scan;
    const area = numberArea(card, region, photo.width, photo.height);
    return decide({
      game,
      matches: matches.filter((match) => match.print.game === game.meta.id),
      lines: area ? await readText(await textPicture(photo, area, region.width, region.turn)) : [],
      preferredLang: preferredLang[game.meta.id],
      sameCard: (print, similarity, langs) => findSameCard(print, similarity, langs, { similarities, gallery, prints }),
      numbers: () => prints.numbers(game.meta.id),
    });
  };

  return {
    recognise: async (file, preferredLang) => {
      const photo = await openPhoto(file);
      const views = [await view(photo)];
      if (views[0]!.similarity < CLEARLY_UPRIGHT)
        for (const turn of OTHER_TURNS) views.push(await view(await turned(photo, turn)));

      const best = Math.max(...views.map(({ similarity }) => similarity));
      if (best < NOTHING) return NOT_FOUND;
      // A number that was read can outweigh a picture that looks slightly better in another turn.
      let answer = NOT_FOUND;
      for (const candidate of views.filter(({ similarity }) => similarity >= best - NUMBER_BONUS)) {
        const next = await identify(candidate, preferredLang);
        if ((next.candidates[0]?.score ?? 0) > (answer.candidates[0]?.score ?? 0)) answer = next;
      }
      return answer;
    },
    fingerprint: async (file) => {
      const picture = await openPhoto(file);
      const { width, height } = picture;
      return (await matcher.fingerprints(picture, [squareOf({ x: 0, y: 0, width, height }, width, height)]))[0]!;
    },
    close: () => prints.close(),
  };
};
