import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { areaIn, takePicture } from './shutter.ts';
import { fakeCanvas } from './testing.tsx';

const live = vi.hoisted(() => ({ video: {}, track: {} }));
vi.mock('./camera.ts', () => ({ liveCamera: () => live }));

/** An upright camera picture of 1080 by 1920 in a window of 400 by 600, which hides 150 pixels above and below. */
const WINDOW = { left: 0, top: 0, width: 400, height: 600 };
const FRAME = { left: 50, top: 90, width: 300, height: 420 } as DOMRect;
const takePhoto = vi.fn<() => Promise<Blob>>();
const settle = () => vi.advanceTimersByTimeAsync(5000);
let canvas: ReturnType<typeof fakeCanvas>;

beforeEach(() => {
  vi.useFakeTimers();
  canvas = fakeCanvas();
  live.track = {};
  live.video = { videoWidth: 1080, videoHeight: 1920, getBoundingClientRect: () => WINDOW };
  vi.stubGlobal(
    'ImageCapture',
    class {
      takePhoto = takePhoto;
    },
  );
  takePhoto.mockReset().mockImplementation(async () => new Blob(['still'], { type: 'image/jpeg' }));
});
afterEach(() => vi.useRealTimers());

describe('the part that is sent', () => {
  test('is the frame with some room around it', () => {
    const area = areaIn({ width: 1080, height: 1920 }, FRAME, live.video as HTMLVideoElement);
    // 300 of 400 points are 810 of 1080 pixels, and the card may stick out a little.
    expect(area).toEqual({ x: 70, y: 303, width: 940, height: 1315 });
  });

  test('never leaves the picture', () => {
    const wide = { left: 0, top: 20, width: 400, height: 560 } as DOMRect;
    const area = areaIn({ width: 1080, height: 1920 }, wide, live.video as HTMLVideoElement);
    expect(area).toMatchObject({ x: 0, width: 1080 });
    const low = { left: 50, top: 400, width: 300, height: 420 } as DOMRect;
    const { y, height } = areaIn({ width: 1080, height: 1920 }, low, live.video as HTMLVideoElement);
    expect(y + height).toBeLessThanOrEqual(1920);
  });

  test('is the same part in a still, which has more pixels and may show more at the sides', () => {
    const area = areaIn({ width: 3024, height: 4032 }, FRAME, live.video as HTMLVideoElement);
    expect(area).toEqual({ x: 526, y: 635, width: 1973, height: 2762 });
  });
});

describe('taking a picture', () => {
  test('shows it at once and sends the still of the camera', async () => {
    canvas.decodes({ width: 3024, height: 4032 });
    const { preview, jpeg } = takePicture(FRAME)!;
    expect(preview).toMatch(/^data:image\/jpeg/);
    await jpeg;
    expect(canvas.draws().at(-1)!.from).toEqual([526, 635, 1973, 2762]);
    expect(canvas.encoded()).toEqual([{ width: 1714, height: 2400 }]);
  });

  test.each([
    ['fails', async () => Promise.reject(new Error('Internal error'))],
    ['takes too long', () => new Promise<Blob>(() => {})],
  ])('sends what the screen showed when the still %s, and does not try again', async (_why, answer) => {
    takePhoto.mockImplementation(answer);
    const first = takePicture(FRAME)!;
    await settle();
    expect(await first.jpeg).toBeInstanceOf(Blob);
    expect(canvas.encoded()).toEqual([{ width: 940, height: 1315 }]);
    await takePicture(FRAME)!.jpeg;
    expect(takePhoto).toHaveBeenCalledOnce();
  });

  test('sends what the screen showed when the still lies on its side', async () => {
    canvas.decodes({ width: 4032, height: 3024 });
    await takePicture(FRAME)!.jpeg;
    expect(canvas.encoded()).toEqual([{ width: 940, height: 1315 }]);
  });

  test('does not ask for a second still while the first is on its way', async () => {
    canvas.decodes({ width: 3024, height: 4032 });
    const photos = [takePicture(FRAME)!, takePicture(FRAME)!];
    await Promise.all(photos.map(({ jpeg }) => jpeg));
    expect(takePhoto).toHaveBeenCalledOnce();
    expect(canvas.encoded()).toHaveLength(2);
  });
});
