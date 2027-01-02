import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, onTestFinished, test, vi } from 'vitest';
import type { JobState, Status } from '#shared/api.ts';
import { addDays, dayOf } from '#shared/days.ts';
import { collectionQuery, queryClient } from '../../app/queries.ts';
import { bootstrap, fakeServer, refusal, setCollection, show } from '../../testing.tsx';
import StatusScreen from './StatusScreen.tsx';

const today = dayOf(new Date());
const finishedAt = new Date().toISOString();
const job = (id: string, changes: Partial<JobState> = {}): JobState => ({
  id,
  state: 'done',
  progress: null,
  message: 'Alles ist aktuell.',
  finishedAt,
  ...changes,
});
const [pokemon, cyberpunk] = bootstrap.games.map(({ id }) => id) as [string, string];
const IDS = [
  'assets',
  ...[pokemon, cyberpunk].flatMap((id) => [`catalog:${id}`, `prices:${id}`]),
  'fingerprints',
  'backup',
];

/** Everything is fine, except for the jobs given. */
const status = (jobs: JobState[] = [], changes: Partial<Status> = {}): Status => ({
  version: '1.0.0',
  games: [
    { id: pokemon, prints: 231_635, products: 0, catalogDay: '2026-12-01', priceDay: today, notes: [] },
    {
      id: cyberpunk,
      prints: 554,
      products: 25,
      catalogDay: today,
      priceDay: addDays(today, -1),
      notes: ['Edition 7011 fehlt.'],
    },
  ],
  recognition: { state: 'ready', progress: null, message: null },
  jobs: IDS.map((id) => jobs.find((entry) => entry.id === id) ?? job(id)),
  backupDay: today,
  danger: null,
  warnings: [],
  ...changes,
});

const card = (title: string) => screen.getByRole('heading', { name: title }).closest('section')!;

test('tells per game how many cards there are, how old the data is and what is odd', async () => {
  fakeServer({ 'GET /api/status': status() });
  show(<StatusScreen />);
  await screen.findByText('231.635 Karten');
  expect(within(card(bootstrap.games[0]!.name)).getByRole('button', { name: /Katalog/ }).textContent).toContain(
    '01.12.2026',
  );
  expect(screen.getByText('554 Karten und 25 Produkte')).toBeTruthy();
  const second = within(card(bootstrap.games[1]!.name));
  expect(second.getByRole('button', { name: /Preise/ }).textContent).toContain('gestern');
  expect(second.getByText('Edition 7011 fehlt.')).toBeTruthy();
});

test('what threatens the whole collection comes first, then the warnings, then everything else', async () => {
  const danger = 'Beim nächsten Neustart des Servers ist alles weg.';
  const warning = 'Im Datenordner sind nur noch 1,2 GB frei.';
  fakeServer({ 'GET /api/status': status([], { danger, warnings: [warning] }) });
  const { container } = show(<StatusScreen />);
  const first = await screen.findByText(danger);
  const second = screen.getByText(warning);
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const third = container.querySelector('section')!;
  expect(second.compareDocumentPosition(third) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('follows a running job every two seconds, then stops asking and fetches what it has changed', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  onTestFinished(() => void vi.useRealTimers());
  const running = (progress: number) =>
    status([job(`prices:${pokemon}`, { state: 'running', progress, message: 'Preise werden gelesen' })]);
  const server = fakeServer({ 'GET /api/status': running(0.43) });
  setCollection([]);
  show(<StatusScreen />);
  const line = await screen.findByRole('button', { name: /43\s%/ });
  expect(line.textContent).toContain('Preise werden gelesen');

  server.on('GET /api/status', running(0.8));
  await act(() => vi.advanceTimersByTimeAsync(2100));
  expect(line.textContent).toMatch(/80\s%/);
  expect(queryClient.getQueryState(collectionQuery.queryKey)!.isInvalidated).toBe(false);

  server.on('GET /api/status', status());
  await act(() => vi.advanceTimersByTimeAsync(2100));
  expect(line.textContent).toBe('Preiseheute');
  expect(queryClient.getQueryState(collectionQuery.queryKey)!.isInvalidated).toBe(true);
  const asked = server.sent('GET /api/status').length;
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(server.sent('GET /api/status')).toHaveLength(asked);
});

test('a failed job says why, and an administrator can start it again', async () => {
  const user = userEvent.setup();
  const reason = 'Der Speicherplatz reicht nicht aus.';
  const server = fakeServer({ 'GET /api/status': status([job('backup', { state: 'failed', message: reason })]) });
  server.on('POST /api/jobs/backup', () => {
    server.on('GET /api/status', status([job('backup', { state: 'waiting', message: null, finishedAt: null })]));
    return Response.json({ id: 'backup' }, { status: 202 });
  });
  show(<StatusScreen />);
  await screen.findByText(reason);
  await user.click(screen.getByRole('button', { name: /Letzte Sicherung/ }));
  const sheet = within(await screen.findByRole('dialog'));
  expect(sheet.getByText(reason)).toBeTruthy();
  await user.click(sheet.getByRole('button', { name: 'Jetzt ausführen' }));
  expect(server.sent('POST /api/jobs/backup')).toHaveLength(1);
  // The answer only says that the job is accepted. What becomes of it is in the status.
  const button = await sheet.findByRole<HTMLButtonElement>('button', { name: 'Wartet' });
  expect(button.disabled).toBe(true);
  expect(screen.queryByText(reason)).toBe(null);
});

test('whoever may not start jobs does not see a button for it', async () => {
  const user = userEvent.setup();
  fakeServer({ 'GET /api/status': status() });
  show(<StatusScreen />, { user: { id: 2, name: 'Ben', admin: false } });
  await user.click(await screen.findByRole('button', { name: /Letzte Sicherung/ }));
  expect(await screen.findByRole('dialog')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Jetzt ausführen' })).toBe(null);
});

test('the recognition shows its download and what went wrong', async () => {
  const downloading = { state: 'downloading' as const, progress: 0.25, message: 'Modell wird geladen' };
  const server = fakeServer({
    'GET /api/status': status([job('assets', { state: 'running', progress: 0.25, message: 'Modell wird geladen' })], {
      recognition: downloading,
    }),
  });
  show(<StatusScreen />);
  expect((await screen.findByRole('button', { name: /Modell wird geladen/ })).textContent).toMatch(/25\s%/);
  server.on(
    'GET /api/status',
    status([], { recognition: { state: 'failed', progress: null, message: 'Der Speicher reicht nicht.' } }),
  );
  await act(() => queryClient.invalidateQueries({ queryKey: ['status'] }));
  await waitFor(() => expect(within(card('Kartenerkennung')).getByText('Der Speicher reicht nicht.')).toBeTruthy());
});

test('without an answer the check of this device is still there', async () => {
  fakeServer({ 'GET /api/status': refusal(500, 'internal', 'Der Server ist gerade nicht bereit.') });
  show(<StatusScreen />);
  expect(await screen.findByText('Der Server ist gerade nicht bereit.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Dieses Gerät' })).toBeTruthy();
});
