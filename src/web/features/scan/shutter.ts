import { liveCamera } from './camera.ts';
import { type Area, draw, encode, type Photo, previewOf, release, type Size } from './photo.ts';

/** A card that fills the frame has this much around it, which is what the recognition expects. */
const ROOM = 1.16;
const LONGEST_STILL_MS = 2000;

/**
 * The part of a picture that lies in the frame on the screen. The picture is what the video shows or a still of the
 * same moment. A still has more pixels and may show more at its shorter sides, but both have the same middle.
 */
export const areaIn = (picture: Size, frame: DOMRect, video: HTMLVideoElement): Area => {
  const view = video.getBoundingClientRect();
  // The video covers its place like a background picture: as small as possible, without a gap.
  const shown = Math.max(view.width / video.videoWidth, view.height / video.videoHeight);
  const perPoint = Math.max(picture.width, picture.height) / Math.max(video.videoWidth, video.videoHeight) / shown;
  const part = (room: number, size: number, offset: number): [start: number, length: number] => {
    const length = Math.min(room, Math.round(size * ROOM * perPoint));
    const start = Math.round(room / 2 + offset * perPoint - length / 2);
    return [Math.min(Math.max(0, start), room - length), length];
  };
  const right = frame.left + frame.width / 2 - (view.left + view.width / 2);
  const down = frame.top + frame.height / 2 - (view.top + view.height / 2);
  const [x, width] = part(picture.width, frame.width, right);
  const [y, height] = part(picture.height, frame.height, down);
  return { x, y, width, height };
};

const isUpright = ({ width, height }: Size) => height > width;

/** The camera refuses a second still while the first is on its way. */
let busy: MediaStreamTrack | null = null;
/** Once a still has failed, the others of the same start of the camera fail as well. */
let withoutStills: MediaStreamTrack | null = null;

/** Asks the camera for a photo in full resolution, which is sharper than the video. */
const takeStill = async (track: MediaStreamTrack): Promise<ImageBitmap> => {
  busy = track;
  const shot = new ImageCapture(track).takePhoto();
  const free = () => {
    if (busy === track) busy = null;
  };
  shot.then(free, free);
  const tooLate = new Promise<never>((_resolve, reject) => {
    setTimeout(() => reject(new Error('No still in time')), LONGEST_STILL_MS);
  });
  return createImageBitmap(await Promise.race([shot, tooLate]));
};

/** Takes a photo of what lies in the frame. Null when the camera is not running. */
export const takePicture = (frame: DOMRect): Photo | null => {
  const live = liveCamera();
  if (!live) return null;
  const { video, track } = live;
  const seen = { width: video.videoWidth, height: video.videoHeight };
  const canvas = draw(video, areaIn(seen, frame, video));

  const best = async (): Promise<Blob> => {
    if (busy === track || withoutStills === track || !('ImageCapture' in window)) return encode(canvas);
    try {
      const still = await takeStill(track);
      // Some versions of iOS forget how the phone was held.
      if (isUpright(still) !== isUpright(seen)) throw new Error('The still is turned');
      const cut = draw(still, areaIn(still, frame, video));
      still.close();
      release(canvas);
      return encode(cut);
    } catch {
      withoutStills = track;
      return encode(canvas);
    }
  };
  return { preview: previewOf(canvas), jpeg: best() };
};
