import { dehydrate } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import type { Status } from '#shared/api.ts';
import { addDays, dayOf } from '#shared/days.ts';
import { persister, queryClient } from '../../app/queries.ts';
import { bootstrap, fakeServer, refusal, setCollection, show } from '../../testing.tsx';
import { addPhoto, openOutbox, outbox } from '../scan/outbox.ts';
import MoreScreen from './MoreScreen.tsx';

const today = dayOf(new Date());
const [pokemon, cyberpunk] = bootstrap.games.map(({ id }) => id) as [string, string];
const game = { prints: 100, products: 0, catalogDay: today, notes: [] };
const status: Status = {
  version: '1.0.0',
  games: [
    { ...game, id: pokemon, priceDay: today },
    { ...game, id: cyberpunk, priceDay: today },
  ],
  recognition: { state: 'ready', progress: null, message: null },
  jobs: [],
  backupDay: today,
  danger: null,
  warnings: [],
};
const failed = { state: 'failed' as const, progress: null, message: 'x', finishedAt: null };

beforeEach(() => {
  vi.spyOn(location, 'replace').mockImplementation(() => {});
});

test('says what every area is about right now', async () => {
  const server = fakeServer({ 'GET /api/status': status });
  const first = show(<MoreScreen />);
  expect(await screen.findByText('Preise von heute')).toBeTruthy();
  expect(screen.getByRole('link', { name: /Konto/ }).textContent).toContain('Anna');
  expect(screen.getByRole('link', { name: /Einstellungen/ }).textContent).toContain('Near Mint');
  first.unmount();

  // The oldest prices count, and everything that wants attention.
  const [current, old] = status.games as [Status['games'][0], Status['games'][0]];
  server.on('GET /api/status', {
    ...status,
    games: [current, { ...old, priceDay: addDays(today, -1) }],
    jobs: [{ ...failed, id: 'backup' }],
    danger: 'Beim nächsten Neustart ist alles weg.',
    warnings: ['Eins.', 'Zwei.'],
  });
  await queryClient.invalidateQueries({ queryKey: ['status'] });
  const second = show(<MoreScreen />);
  expect(await screen.findByText('Preise von gestern')).toBeTruthy();
  expect(screen.getByText('4 Hinweise')).toBeTruthy();
  second.unmount();

  // No job has failed, but without its model nobody can scan.
  const recognition = { state: 'failed', progress: null, message: 'Die Kartenerkennung konnte nicht starten.' };
  server.on('GET /api/status', { ...status, recognition });
  await queryClient.invalidateQueries({ queryKey: ['status'] });
  show(<MoreScreen />);
  expect(await screen.findByText('1 Hinweis')).toBeTruthy();
});

test('leads to the phone and the folders, but only in the Windows program', async () => {
  fakeServer({ 'GET /api/status': status });
  const first = show(<MoreScreen />);
  expect(screen.queryByText('Handy verbinden')).toBeNull();
  first.unmount();

  const postMessage = vi.fn();
  vi.stubGlobal('chrome', { webview: { postMessage } });
  onTestFinished(() => void vi.unstubAllGlobals());
  show(<MoreScreen />);
  await userEvent.setup().click(screen.getByRole('button', { name: /Handy verbinden/ }));
  await userEvent.setup().click(screen.getByRole('button', { name: /Ordner der Sammlung/ }));
  expect(postMessage.mock.calls).toEqual([['phone'], ['folders']]);
});

const signOut = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Abmelden' }));
  const sheet = within(await screen.findByRole('dialog'));
  const question = sheet.getByText(/Kopie deiner Sammlung/).textContent;
  await user.click(sheet.getByRole('button', { name: 'Abmelden' }));
  return question;
};
/** The copy of the collection on the device. */
const stored = () => persister.restoreClient();

test('signing out ends the session and leaves nothing on the device', async () => {
  const server = fakeServer({ 'GET /api/status': status, 'POST /api/logout': new Response(null, { status: 204 }) });
  localStorage.setItem('kartei-theme', 'dark');
  setCollection([]);
  await persister.persistClient({ timestamp: 1, buster: '1', clientState: dehydrate(queryClient) });
  await waitFor(async () => expect(await stored()).toBeTruthy(), { timeout: 4000 });
  show(<MoreScreen />);
  await signOut();
  await waitFor(() => expect(location.replace).toHaveBeenCalledWith('/'));
  expect(server.sent('POST /api/logout')).toHaveLength(1);
  expect(await stored()).toBe(undefined);
  expect(queryClient.getQueryData(['collection'])).toBe(undefined);
  expect(localStorage.length).toBe(0);
}, 10_000);

const photosAfterRestart = async () => {
  vi.resetModules();
  const restarted = await import('../scan/outbox.ts');
  await restarted.openOutbox(bootstrap.user.id);
  return restarted.outbox.get();
};

test('warns before signing out that photos would be lost which the server does not have yet', async () => {
  const server = fakeServer({
    'GET /api/status': status,
    'POST /api/logout': refusal(500, 'internal', 'Der Server ist nicht bereit.'),
  });
  await openOutbox(bootstrap.user.id);
  const photo = { preview: '', jpeg: Promise.resolve(new Blob(['jpeg'])) };
  addPhoto(photo);
  addPhoto(photo);
  show(<MoreScreen />);
  expect(await signOut()).toContain('2 Fotos sind noch nicht auf dem Server und gehen verloren.');
  await screen.findByText('Der Server ist nicht bereit.');
  expect(await photosAfterRestart()).toHaveLength(2);

  server.on('POST /api/logout', new Response(null, { status: 204 }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  await signOut();
  await waitFor(() => expect(location.replace).toHaveBeenCalledWith('/'));
  expect(outbox.get()).toEqual([]);
  expect(await photosAfterRestart()).toEqual([]);
});

test('a session that has already ended is no obstacle', async () => {
  fakeServer({
    'GET /api/status': status,
    'POST /api/logout': refusal(401, 'login-required', 'Bitte melde dich an.'),
  });
  await openOutbox(bootstrap.user.id);
  addPhoto({ preview: '', jpeg: Promise.resolve(new Blob(['jpeg'])) });
  show(<MoreScreen />);
  await signOut();
  await waitFor(() => expect(location.replace).toHaveBeenCalledWith('/'));
  expect(await photosAfterRestart()).toEqual([]);
});

test('without the server one stays signed in and is told so', async () => {
  fakeServer({
    'GET /api/status': status,
    'POST /api/logout': refusal(500, 'internal', 'Der Server ist nicht bereit.'),
  });
  setCollection([]);
  show(<MoreScreen />);
  await signOut();
  expect(await screen.findByText('Der Server ist nicht bereit.')).toBeTruthy();
  expect(location.replace).not.toHaveBeenCalled();
  expect(queryClient.getQueryData(['collection'])).toBeTruthy();
});
