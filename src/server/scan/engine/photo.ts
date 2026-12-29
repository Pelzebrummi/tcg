import sharp, { type Region, type Sharp } from 'sharp';

/** Pixels in the order red, green, blue without padding. */
export interface Photo {
  data: Buffer;
  width: number;
  height: number;
}

/** The file is no picture or damaged. The message is shown to the user. */
export class PhotoError extends Error {}

export type Turn = 0 | 90 | 180 | 270;

/** Larger photos hold no more readable text and only cost time. */
const LONGEST = 2400;

const raw = ({ data, width, height }: Photo) => sharp(data, { raw: { width, height, channels: 3 } });

const pixels = async (image: Sharp): Promise<Photo> => {
  const { data, info } = await image.toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

export const openPhoto = async (file: string): Promise<Photo> => {
  try {
    return await pixels(
      sharp(file, { failOn: 'error' })
        .rotate()
        .resize({ width: LONGEST, height: LONGEST, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .removeAlpha(),
    );
  } catch (error) {
    throw new PhotoError('Das Foto lässt sich nicht öffnen.', { cause: error });
  }
};

/** The photo turned clockwise. */
export const turned = async (photo: Photo, turn: Turn): Promise<Photo> =>
  turn === 0 ? photo : pixels(raw(photo).rotate(turn));

/** A part of the photo, stretched to the given size. */
export const cutOut = async (photo: Photo, part: Region, width: number, height: number): Promise<Buffer> =>
  (await pixels(raw(photo).extract(part).resize(width, height, { fit: 'fill', kernel: 'linear' }))).data;

/**
 * The photo tilted clockwise. The corners repeat the pixels at its edge: in one plain colour they would have edges
 * that the text finder joins with the text next to them.
 */
const tilted = async (photo: Photo, degrees: number): Promise<Photo> => {
  const cos = Math.abs(Math.cos((degrees * Math.PI) / 180));
  const sin = Math.abs(Math.sin((degrees * Math.PI) / 180));
  const width = Math.round(photo.width * cos + photo.height * sin);
  const height = Math.round(photo.width * sin + photo.height * cos);
  const x = Math.ceil((width * cos + height * sin - photo.width) / 2);
  const y = Math.ceil((width * sin + height * cos - photo.height) / 2);
  const wide = await pixels(raw(photo).extend({ left: x, right: x, top: y, bottom: y, extendWith: 'copy' }));
  const all = await pixels(raw(wide).rotate(degrees));
  const middle = {
    left: Math.floor((all.width - width) / 2),
    top: Math.floor((all.height - height) / 2),
    width,
    height,
  };
  return pixels(raw(all).extract(middle));
};

/** A part of the photo prepared for the text finder: scaled, straightened, sides filled up to multiples of 32. */
export const textPicture = async (photo: Photo, part: Region, width: number, degrees: number): Promise<Photo> => {
  const height = Math.max(1, Math.round((part.height * width) / part.width));
  const scaled = await pixels(raw(photo).extract(part).resize(width, height, { fit: 'fill', kernel: 'cubic' }));
  const level = degrees === 0 ? scaled : await tilted(scaled, degrees);
  const right = -level.width & 31;
  const bottom = -level.height & 31;
  return right || bottom ? pixels(raw(level).extend({ right, bottom, extendWith: 'copy' })) : level;
};
