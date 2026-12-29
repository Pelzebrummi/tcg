import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { camera, setLight, setOnScreen, setVideo, startCamera, startWithTab } from './camera.ts';
import { fakeCamera, setHidden } from './testing.tsx';

const { holds, holdUpdates } = vi.hoisted(() => {
  const holds = new Set<symbol>();
  const holdUpdates = () => {
    const hold = Symbol('hold');
    holds.add(hold);
    return () => holds.delete(hold);
  };
  return { holds, holdUpdates };
});
vi.mock('../../app/update.ts', () => ({ holdUpdates }));

const video = { srcObject: null as unknown, play: async () => {} };
/** Long enough for the dark moment at the start of the picture. */
const begin = () => vi.advanceTimersByTimeAsync(1000);

let clock = Date.now();
beforeEach(() => {
  // Every test starts long after the one before has used the camera.
  clock += 3_600_000;
  vi.useFakeTimers({ now: clock });
  setVideo(video as unknown as HTMLVideoElement);
});
afterEach(() => {
  setOnScreen(false);
  camera.set({ state: 'off' });
  expect(holds.size).toBe(0);
  vi.useRealTimers();
});

describe('starting', () => {
  test('asks for the camera inside the tap, once, and shows the picture after its black first moment', async () => {
    const { ask, stream } = fakeCamera();
    setOnScreen(true);
    expect(ask).not.toHaveBeenCalled();
    startCamera();
    startCamera();
    expect(ask).toHaveBeenCalledOnce();
    expect(camera.get()).toEqual({ state: 'starting' });
    await vi.advanceTimersByTimeAsync(300);
    expect(video.srcObject).toBe(stream);
    expect(camera.get()).toEqual({ state: 'starting' });
    await begin();
    expect(camera.get()).toEqual({ state: 'live', light: null, zoom: null });
  });

  test('a refusal within a blink means that iOS has locked the camera', async () => {
    const { ask } = fakeCamera();
    ask.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    setOnScreen(true);
    startCamera();
    await vi.advanceTimersByTimeAsync(0);
    expect(camera.get()).toEqual({ state: 'blocked', obstacle: 'locked' });
  });

  test('after a real no the tab does not ask again, the button does', async () => {
    const { ask } = fakeCamera();
    ask.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      throw new DOMException('', 'NotAllowedError');
    });
    setOnScreen(true);
    startWithTab();
    await vi.advanceTimersByTimeAsync(3000);
    expect(camera.get()).toEqual({ state: 'blocked', obstacle: 'denied' });
    setOnScreen(false);
    startWithTab();
    setOnScreen(true);
    expect(ask).toHaveBeenCalledOnce();
    startCamera();
    expect(ask).toHaveBeenCalledTimes(2);
    await begin();
    expect(camera.get().state).toBe('live');
  });

  test.each([
    ['NotFoundError', 'missing'],
    ['NotReadableError', 'busy'],
  ])('%s is told as "%s"', async (name, obstacle) => {
    const { ask } = fakeCamera();
    ask.mockRejectedValueOnce(new DOMException('', name));
    startCamera();
    await vi.advanceTimersByTimeAsync(0);
    expect(camera.get()).toEqual({ state: 'blocked', obstacle });
  });

  test('without HTTPS the screen knows at once that there is no live camera', () => {
    fakeCamera({ isSecure: false });
    setOnScreen(true);
    expect(camera.get()).toEqual({ state: 'blocked', obstacle: 'insecure' });
  });

  test('a camera that never shows a picture is given up', async () => {
    const { tracks } = fakeCamera();
    setVideo({ ...video, play: () => new Promise(() => {}) } as unknown as HTMLVideoElement);
    startCamera();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(camera.get()).toEqual({ state: 'blocked', obstacle: 'busy' });
    expect(tracks[0]!.stop).toHaveBeenCalled();
  });
});

describe('stopping', () => {
  test('happens when the screen is left, and new versions may load again', async () => {
    const { tracks } = fakeCamera();
    setOnScreen(true);
    startCamera();
    await begin();
    expect(holds.size).toBe(1);
    setOnScreen(false);
    expect(tracks[0]!.stop).toHaveBeenCalled();
    expect(video.srcObject).toBe(null);
    expect(camera.get()).toEqual({ state: 'off' });
    expect(holds.size).toBe(0);
  });

  test('also ends a camera that answers only after the screen was left', async () => {
    const { ask, tracks, answer } = fakeCamera();
    ask.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return answer();
    });
    setOnScreen(true);
    startCamera();
    setOnScreen(false);
    await vi.advanceTimersByTimeAsync(3000);
    expect(tracks[0]!.stop).toHaveBeenCalled();
    expect(video.srcObject).toBe(null);
    expect(camera.get()).toEqual({ state: 'off' });
  });

  test('happens when the app is put away; soon after the return it starts by itself', async () => {
    const { ask, tracks } = fakeCamera();
    setOnScreen(true);
    startCamera();
    await begin();
    setHidden(true);
    expect(tracks[0]!.stop).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    setHidden(false);
    expect(ask).toHaveBeenCalledTimes(2);
    await begin();
    expect(camera.get().state).toBe('live');
  });

  test('after a longer break iOS would ask without a tap, so the button waits', async () => {
    const { ask } = fakeCamera();
    setOnScreen(true);
    startCamera();
    await begin();
    setHidden(true);
    await vi.advanceTimersByTimeAsync(120_000);
    setHidden(false);
    expect(ask).toHaveBeenCalledOnce();
    expect(camera.get()).toEqual({ state: 'off' });
  });

  test('a refusal without a tap blames nobody and shows the button', async () => {
    const { ask } = fakeCamera();
    setOnScreen(true);
    startCamera();
    await begin();
    setHidden(true);
    ask.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    setHidden(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(camera.get()).toEqual({ state: 'off' });
  });

  test('the system may take the camera away', async () => {
    const { tracks } = fakeCamera();
    setOnScreen(true);
    startCamera();
    await begin();
    tracks[0]!.dispatchEvent(new Event('ended'));
    expect(camera.get()).toEqual({ state: 'off' });
  });
});

test('the light goes on together with the chosen zoom, and off again when the camera refuses', async () => {
  const { tracks } = fakeCamera({ torch: true, zoom: { min: 0.5, max: 10 } });
  setOnScreen(true);
  startCamera();
  await begin();
  expect(camera.get()).toEqual({ state: 'live', light: false, zoom: 1 });
  await setLight(true);
  expect(tracks[0]!.applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ torch: true, zoom: 1 }] });
  expect(camera.get()).toMatchObject({ light: true });
  tracks[0]!.applyConstraints.mockRejectedValueOnce(new DOMException('', 'OverconstrainedError'));
  await setLight(false);
  expect(camera.get()).toMatchObject({ light: true });
});
