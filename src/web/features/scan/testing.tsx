// For tests, not part of the app: photos, and stand-ins for what the test environment lacks, a canvas and a camera.
import { act, screen } from '@testing-library/react';
import { onTestFinished, vi } from 'vitest';
import type { ScanInfo, Settings } from '#shared/api.ts';
import { forgetScreens } from '../../app/memory.ts';
import { router } from '../../app/router.ts';
import { useSecondTapGuard } from '../../app/taps.ts';
import { fakeServer, samplePrint, setCollection, settings, show } from '../../testing.tsx';
import type { Photo } from './photo.ts';
import ScanScreen from './ScanScreen.tsx';

interface Size {
  width: number;
  height: number;
}
interface Draw {
  source: unknown;
  from: number[];
  to: number[];
}

/** Every picture file has the size given last, or is unreadable. Tells what was drawn and encoded. */
export const fakeCanvas = () => {
  const draws: Draw[] = [];
  const fills: { style: string; area: number[] }[] = [];
  const encoded: Size[] = [];
  const made = new Set<HTMLCanvasElement>();
  let bitmap: (Size & { close: () => void }) | null = null;
  vi.stubGlobal('createImageBitmap', async () => {
    if (!bitmap) throw new DOMException('The source image could not be decoded.', 'InvalidStateError');
    return bitmap;
  });
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    made.add(this);
    const pen = {
      fillStyle: '',
      fillRect: (...area: number[]) => fills.push({ style: pen.fillStyle, area }),
      drawImage: (source: unknown, ...areas: number[]) =>
        draws.push({ source, from: areas.slice(0, 4), to: areas.slice(4) }),
    };
    return pen as unknown as CanvasRenderingContext2D;
  } as never);
  const blob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback,
    type,
  ) {
    encoded.push({ width: this.width, height: this.height });
    callback(new Blob([`jpeg ${encoded.length}`], { type }));
  });
  const url = vi
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockImplementation((type) => `data:${type};base64,${draws.length}`);
  onTestFinished(() => {
    for (const spy of [context, blob, url]) spy.mockRestore();
    vi.unstubAllGlobals();
  });
  return {
    decodes: (size: Size | null) => {
      bitmap = size && { ...size, close: vi.fn() };
      return bitmap;
    },
    draws: () => draws,
    fills: () => fills,
    encoded: () => encoded,
    made: () => [...made],
  };
};

type FakeTrack = EventTarget & {
  stop: ReturnType<typeof vi.fn>;
  applyConstraints: ReturnType<typeof vi.fn<(wish: object) => Promise<void>>>;
};

/** A phone with a camera that starts at once. */
export const fakeCamera = ({
  isSecure = true,
  ...abilities
}: {
  isSecure?: boolean;
  torch?: boolean;
  zoom?: { min: number; max: number };
} = {}) => {
  const tracks: FakeTrack[] = [];
  const stream = { getTracks: () => tracks, getVideoTracks: () => tracks } as unknown as MediaStream;
  const answer = () => {
    const track = Object.assign(new EventTarget(), {
      stop: vi.fn(),
      applyConstraints: vi.fn(async () => {}),
      getCapabilities: () => abilities,
    });
    tracks.unshift(track);
    return stream;
  };
  const ask = vi.fn(async (_wish: MediaStreamConstraints) => answer());
  vi.stubGlobal('isSecureContext', isSecure);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: isSecure ? { getUserMedia: ask } : undefined,
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });
  return { ask, answer, stream, tracks };
};

/** Puts the app away or brings it back. */
export const setHidden = (isHidden: boolean): void => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: isHidden });
  document.dispatchEvent(new Event('visibilitychange'));
};

/** A photo as the server knows it. */
export const sampleScan = (changes: Partial<ScanInfo> = {}): ScanInfo => ({
  id: 'a'.repeat(32),
  state: 'done',
  message: null,
  certainty: 'sure',
  lang: 'de',
  candidates: [{ print: samplePrint(), variantKey: null }],
  ...changes,
});

export const samplePhoto = (text = 'foto'): Photo => ({
  preview: `data:image/jpeg;base64,${text}`,
  jpeg: Promise.resolve(new Blob([text], { type: 'image/jpeg' })),
});

/** Makes the window as narrow as a phone. */
export const onPhone = (): void => {
  const { happyDOM } = window as unknown as { happyDOM: { setViewport(size: object): void } };
  happyDOM.setViewport({ width: 390, height: 844 });
  onTestFinished(() => happyDOM.setViewport({ width: 1024, height: 768 }));
};

const Frame = () => {
  useSecondTapGuard();
  return <ScanScreen />;
};

/** Opens the scan screen while these photos wait on the server. */
export const openScan = async (scans: ScanInfo[] = [], changes: Partial<Settings> = {}) => {
  const server = fakeServer({
    'GET /api/scans': scans,
    'POST /api/recognition/warm': new Response(null, { status: 204 }),
    'GET /api/catalog/print': samplePrint(),
  });
  setCollection([]);
  forgetScreens();
  act(() => router.tab('/scannen'));
  show(<Frame />, { settings: { ...settings, ...changes } });
  await screen.findByRole('heading', { name: 'Scannen', level: 1 });
  return server;
};
