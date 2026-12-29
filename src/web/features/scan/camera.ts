import { createStore } from '../../app/store.ts';
import { holdUpdates } from '../../app/update.ts';

/*
 * The live camera. iOS sets the rules: ask for it inside a tap, end it when the app is put away, and show it in one
 * <video> that stays for as long as the app runs.
 */

export type Obstacle =
  /** Without HTTPS browsers have no camera. */
  | 'insecure'
  /** The person said no. */
  | 'denied'
  /** iOS refuses without asking. Only closing the app helps (WebKit bugs 329593 and 332895). */
  | 'locked'
  | 'missing'
  /** Taken by another app, or it shows no picture. */
  | 'busy';

export type CameraState =
  | { state: 'off' }
  | { state: 'starting' }
  /** Light and zoom are null when the camera cannot do it. */
  | { state: 'live'; light: boolean | null; zoom: 1 | 2 | null }
  | { state: 'blocked'; obstacle: Obstacle };

/** Not in the types of the browser yet. */
type Abilities = MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number } };

export const camera = createStore<CameraState>({ state: 'off' });

const WISH: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
};
/** iOS answers a question the person really saw much later than this. */
const BLINK_MS = 100;
/** The first pictures are black or badly cut. The screen covers them. */
const COVER_MS = 400;
const LONGEST_START_MS = 5000;
/** Up to a minute after the camera was used last, iOS gives it back without asking and without a tap. */
const FRESH_MS = 50_000;

let video: HTMLVideoElement | null = null;
let stream: MediaStream | null = null;
let isOnScreen = false;
/** Tells late answers of an earlier start from the current one. */
let attempt = 0;
let usedAt = Number.NEGATIVE_INFINITY;
let release: (() => void) | null = null;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const isRunning = () => ['starting', 'live'].includes(camera.get().state);

const end = (opened: MediaStream) => {
  for (const track of opened.getTracks()) track.stop();
};

export const stopCamera = (): void => {
  attempt++;
  if (stream) {
    end(stream);
    usedAt = Date.now();
  }
  stream = null;
  // A stream that is exchanged directly can leave a frozen picture.
  if (video) video.srcObject = null;
  release?.();
  release = null;
  if (isRunning()) camera.set({ state: 'off' });
};

const block = (obstacle: Obstacle) => {
  stopCamera();
  camera.set({ state: 'blocked', obstacle });
};

const show = async (opened: MediaStream, mine: number) => {
  stream = opened;
  const [track] = opened.getVideoTracks();
  track!.addEventListener('ended', stopCamera);
  if (!video) return stopCamera();
  video.srcObject = opened;
  const playing = video.play().then(
    () => true,
    () => false,
  );
  const hasPicture = await Promise.race([playing, pause(LONGEST_START_MS).then(() => false)]);
  if (mine === attempt && !hasPicture) return block('busy');
  await pause(COVER_MS);
  if (mine !== attempt) return;
  const { torch, zoom }: Abilities = track!.getCapabilities?.() ?? {};
  camera.set({ state: 'live', light: torch ? false : null, zoom: zoom && zoom.max >= 2 ? 1 : null });
};

const obstacleOf = (error: unknown, afterMs: number): Obstacle => {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return afterMs < BLINK_MS ? 'locked' : 'denied';
  return name === 'NotFoundError' || name === 'OverconstrainedError' ? 'missing' : 'busy';
};

const open = (inTap: boolean) => {
  if (isRunning()) return;
  if (!navigator.mediaDevices) return block(isSecureContext ? 'missing' : 'insecure');
  const mine = ++attempt;
  const askedAt = performance.now();
  camera.set({ state: 'starting' });
  release = holdUpdates();
  navigator.mediaDevices.getUserMedia(WISH).then(
    (opened) => (mine === attempt ? show(opened, mine) : end(opened)),
    (error: unknown) => {
      if (mine !== attempt) return;
      const obstacle = obstacleOf(error, performance.now() - askedAt);
      // Without a tap a refusal means nothing. The button asks properly.
      if (!inTap && (obstacle === 'denied' || obstacle === 'locked')) stopCamera();
      else block(obstacle);
    },
  );
};

/** Must be called directly in the handler of a tap. */
export const startCamera = (): void => open(true);

/** The tap on the tab of the scan screen. It does not insist after the camera was refused. */
export const startWithTab = (): void => {
  if (camera.get().state === 'off') open(true);
};

const resume = () => {
  if (Date.now() - usedAt < FRESH_MS && camera.get().state === 'off') open(false);
};

/** The scan screen has appeared or was left. */
export const setOnScreen = (next: boolean): void => {
  isOnScreen = next;
  if (!next) stopCamera();
  else if (!navigator.mediaDevices) open(false);
  else resume();
};

export const setVideo = (element: HTMLVideoElement | null): void => {
  video = element;
};

const adjust = async (changes: { light?: boolean; zoom?: 1 | 2 }) => {
  const before = camera.get();
  const track = stream?.getVideoTracks()[0];
  if (before.state !== 'live' || !track) return;
  const next = { ...before, ...changes };
  camera.set(next);
  try {
    // Every call replaces the wishes of the one before, so both are always named.
    const wish = { ...(next.light !== null && { torch: next.light }), ...(next.zoom !== null && { zoom: next.zoom }) };
    await track.applyConstraints({ advanced: [wish as MediaTrackConstraintSet] });
  } catch {
    if (camera.get() === next) camera.set(before);
  }
};

export const setLight = (light: boolean): Promise<void> => adjust({ light });
export const setZoom = (zoom: 1 | 2): Promise<void> => adjust({ zoom });

/** Where the picture is and where it comes from, while the camera runs. */
export const liveCamera = (): { video: HTMLVideoElement; track: MediaStreamTrack } | null => {
  const track = stream?.getVideoTracks()[0];
  return camera.get().state === 'live' && video && track ? { video, track } : null;
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopCamera();
  else if (isOnScreen) resume();
});
