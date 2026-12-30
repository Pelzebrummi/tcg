import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { queryClient, scansQuery } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { Shell } from '../../app/Shell.tsx';
import { bootstrap, fakeServer, lookAround, refusal, setCollection, show } from '../../testing.tsx';
import { camera } from './camera.ts';
import { forgetPhotos, outbox } from './outbox.ts';
import { ScanButton } from './ScanButton.tsx';
import { fakeCamera, fakeCanvas, onPhone, openScan, samplePhoto, sampleScan } from './testing.tsx';

const { ids, takePicture } = vi.hoisted(() => ({ ids: { next: 1 }, takePicture: vi.fn() }));
vi.mock('../../app/api.ts', async (original) => ({
  ...(await original<typeof import('../../app/api.ts')>()),
  newRequestId: () => `foto-${ids.next++}`,
}));
vi.mock('./shutter.ts', () => ({ takePicture }));

beforeEach(() => {
  ids.next = 1;
  takePicture.mockReset().mockImplementation(() => samplePhoto());
});
afterEach(async () => {
  await forgetPhotos();
  camera.set({ state: 'off' });
});

const tap = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
const file = (type: string) => new File(['x'], 'karte', { type });
const arriving = (id: string) => sampleScan({ id, state: 'waiting', certainty: null, candidates: [] });

describe('the phone', () => {
  beforeEach(onPhone);

  /** Taps a button and finds the input for files it opens. */
  const inputOf = async (name: string) => {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await tap(name);
    const [input] = click.mock.contexts as HTMLInputElement[];
    click.mockRestore();
    return input!;
  };
  const start = () => act(() => camera.set({ state: 'live', light: null, zoom: null }));

  test('when iOS refuses its camera at once, the camera app takes the photo', async () => {
    fakeCamera().ask.mockRejectedValue(new DOMException('', 'NotAllowedError'));
    fakeCanvas().decodes({ width: 3024, height: 4032 });
    const server = await openScan();
    server.on('PUT /api/scans/foto-1', arriving('foto-1'));
    server.on('GET /api/scans/foto-1', sampleScan({ id: 'foto-1' }));
    await tap('Kamera starten');
    expect(await screen.findByRole('heading', { name: 'Kamera gesperrt' })).toBeTruthy();
    const input = await inputOf('Foto aufnehmen');
    expect(input.getAttribute('capture')).toBe('environment');
    await userEvent.upload(input, file('image/jpeg'));
    const sheet = within(await screen.findByRole('dialog', { name: 'Neue Karte' }));
    expect(await sheet.findByRole('button', { name: 'In die Sammlung' })).toBeTruthy();
    expect(server.sent('PUT /api/scans/foto-1')).toHaveLength(1);
  });

  test('without HTTPS it says why and leaves the photo to the camera app', async () => {
    fakeCamera({ isSecure: false });
    await openScan();
    await tap('Kamera starten');
    expect(await screen.findByText(/^Ohne HTTPS darf Kartei die Kamera nicht selbst zeigen/)).toBeTruthy();
    expect((await inputOf('Foto aufnehmen')).getAttribute('capture')).toBe('environment');
  });

  test('a device without a camera can still send photos it has', async () => {
    fakeCamera().ask.mockRejectedValue(new DOMException('', 'NotFoundError'));
    await openScan();
    await tap('Kamera starten');
    const input = await inputOf('Fotos auswählen');
    expect(input.hasAttribute('capture')).toBe(false);
    expect(input.multiple).toBe(true);
  });

  test('a photo opens its sheet at once, long before there is a result', async () => {
    const server = await openScan();
    let finish = (_: unknown) => {};
    server.on('PUT /api/scans/foto-1', () => new Promise((resolve) => (finish = resolve)));
    start();
    await tap('Foto aufnehmen');
    const sheet = within(screen.getByRole('dialog', { name: 'Neue Karte' }));
    expect(sheet.getAllByText('Karte wird erkannt').length).toBeGreaterThan(0);
    expect(sheet.getByAltText('Dein Foto').getAttribute('src')).toMatch(/^data:image\/jpeg/);
    expect(server.sent('POST /api/recognition/warm')).toHaveLength(1);
    finish(sampleScan({ id: 'foto-1' }));
    expect(await sheet.findByRole('button', { name: 'In die Sammlung' })).toBeTruthy();
  });

  test('in series mode the camera stays in view and the photos collect below it', async () => {
    const server = await openScan();
    server.on('PATCH /api/settings', { ...bootstrap.settings, seriesMode: true });
    server.on('PUT /api/scans/foto-1', sampleScan({ id: 'foto-1' }));
    server.on('PUT /api/scans/foto-2', () => {
      throw new TypeError('Failed to fetch');
    });
    start();
    await tap('Serie');
    expect(server.sent('PATCH /api/settings').map(({ body }) => body)).toEqual([{ seriesMode: true }]);
    await tap('Foto aufnehmen');
    expect(await screen.findByRole('button', { name: 'Flammpfote' })).toBeTruthy();
    // A second photo so soon would be a tap that bounced.
    await new Promise((resolve) => setTimeout(resolve, 400));
    await tap('Foto aufnehmen');
    expect(await screen.findByRole('button', { name: 'Noch nicht gesendet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Noch nicht bestätigt: 2 Fotos' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBe(null);
  });

  test('a photo that could not be sent says why, and once discarded it stays away', async () => {
    const server = await openScan();
    server.on('PUT /api/scans/foto-1', refusal(500, 'internal', 'Der Speicherplatz reicht nicht aus.'));
    server.on('DELETE /api/scans/foto-1', refusal(500, 'internal', 'Der Speicherplatz reicht nicht aus.'));
    start();
    await tap('Foto aufnehmen');
    expect(await screen.findByText(/^Der Speicherplatz reicht nicht aus\./)).toBeTruthy();
    lookAround();
    await tap('Verwerfen');
    const question = within(await screen.findByRole('dialog', { name: 'Foto verwerfen?' }));
    lookAround();
    await userEvent.click(question.getByRole('button', { name: 'Verwerfen' }));
    await waitFor(() => expect(server.sent('DELETE /api/scans/foto-1')).toHaveLength(1));
    // The server has it all the same, and has not heard yet that nobody wants it.
    act(() => queryClient.setQueryData(scansQuery.queryKey, [sampleScan({ id: 'foto-1' }), sampleScan({ id: 'b' })]));
    expect(await screen.findAllByRole('button', { name: 'Flammpfote' })).toHaveLength(1);
  });

  test('the shutter does not bounce', async () => {
    const server = await openScan([], { seriesMode: true });
    server.on('PUT /api/scans/foto-1', sampleScan({ id: 'foto-1' }));
    start();
    const shutter = screen.getByRole('button', { name: 'Foto aufnehmen' });
    act(() => {
      shutter.click();
      shutter.click();
    });
    expect(takePicture).toHaveBeenCalledOnce();
  });
});

describe('in the app', () => {
  const enter = async () => {
    const server = fakeServer({ 'GET /api/scans': [sampleScan({ id: 'a' }), sampleScan({ id: 'b' })] });
    setCollection([]);
    act(() => router.tab('/mehr'));
    show(<Shell bootstrap={bootstrap} />);
    return server;
  };
  const goTo = async (name: RegExp) => userEvent.click(await screen.findByRole('link', { name }));

  test('the tap on the tab starts the camera, and leaving the screen stops it', async () => {
    onPhone();
    const { ask, tracks } = fakeCamera();
    const source = vi.spyOn(HTMLMediaElement.prototype, 'srcObject', 'set').mockImplementation(() => {});
    await enter();
    await goTo(/^Scannen/);
    expect(ask).toHaveBeenCalledOnce();
    await waitFor(() => expect(camera.get().state).toBe('live'));
    lookAround();
    await goTo(/^Übersicht/);
    expect(tracks[0]!.stop).toHaveBeenCalled();
    expect(source).toHaveBeenLastCalledWith(null);
    expect(camera.get().state).toBe('off');
    source.mockRestore();
  });

  test('so does the button of an empty collection', async () => {
    onPhone();
    router.tab('/');
    const { ask } = fakeCamera();
    show(<ScanButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Karte scannen' }));
    // iOS allows it only within the tap.
    expect(ask).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(router.place().path).toBe('/scannen'));
  });

  test('the tab tells how many photos wait, and on the desktop it needs no camera', async () => {
    const { ask } = fakeCamera();
    await enter();
    await goTo(/^Scannen 2 noch nicht bestätigt$/);
    expect(await screen.findAllByRole('button', { name: 'Flammpfote übernehmen' })).toHaveLength(2);
    expect(ask).not.toHaveBeenCalled();
  });
});

describe('the desktop', () => {
  const dropped = (type: string) => ({ dataTransfer: { types: ['Files'], files: [file(type)] } });

  test('pictures of any kind that are dropped or pasted are sent as JPEG', async () => {
    const canvas = fakeCanvas();
    canvas.decodes({ width: 3000, height: 4000 });
    const server = await openScan();
    for (const id of ['foto-1', 'foto-2']) {
      server.on(`PUT /api/scans/${id}`, arriving(id));
      server.on(`GET /api/scans/${id}`, sampleScan({ id }));
    }
    fireEvent.dragOver(window, dropped('image/png'));
    expect(screen.getByText('Fotos hier ablegen')).toBeTruthy();
    fireEvent.drop(window, dropped('image/png'));
    expect(screen.queryByText('Fotos hier ablegen')).toBe(null);
    expect(await screen.findByRole('dialog', { name: 'Neue Karte' })).toBeTruthy();
    fireEvent.paste(window, { clipboardData: { files: [file('image/webp')] } });
    await waitFor(() => expect(server.sent('PUT /api/scans/foto-2')).toHaveLength(1));
    const sent = ['foto-1', 'foto-2'].map((id) => server.sent(`PUT /api/scans/${id}`)[0]!.body as Blob);
    expect(sent.map(({ type }) => type)).toEqual(['image/jpeg', 'image/jpeg']);
    expect(canvas.encoded()).toEqual([
      { width: 1800, height: 2400 },
      { width: 1800, height: 2400 },
    ]);
  });

  test('a file that is no picture is refused with a reason', async () => {
    fakeCanvas().decodes(null);
    await openScan();
    fireEvent.drop(window, dropped('text/plain'));
    expect(await screen.findByText(/^„karte“ lässt sich nicht lesen/)).toBeTruthy();
    expect(outbox.get()).toEqual([]);
  });

  test('of several unreadable files all are counted and the first ones named', async () => {
    fakeCanvas().decodes(null);
    await openScan();
    const files = [1, 2, 3, 4, 5, 6, 7].map((number) => new File([], `${number}.heic`));
    fireEvent.drop(window, { dataTransfer: { types: ['Files'], files } });
    const names = '„1.heic“, „2.heic“, „3.heic“, „4.heic“, „5.heic“ und 2 weitere';
    expect(await screen.findByText(new RegExp(`^7 Dateien lassen sich nicht lesen: ${names}\\.`))).toBeTruthy();
  });

  test('a cell copied in Excel, which is a text and a picture, goes into the field as a text', async () => {
    fakeCanvas().decodes({ width: 3000, height: 4000 });
    await openScan([sampleScan({ certainty: 'none', candidates: [] })]);
    await tap('Keine passende Karte gefunden');
    const field = await screen.findByRole('searchbox');
    const paste = (...types: string[]) =>
      fireEvent.paste(field, { clipboardData: { types, files: [file('image/png')] } });
    // False means that the app has taken it.
    expect(paste('text/plain', 'text/html', 'Files')).toBe(true);
    expect(paste('Files')).toBe(false);
  });
});
