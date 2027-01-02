import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import type { JobState, Status } from '#shared/api.ts';
import type { PrintSummary } from '#shared/card.ts';
import type { GameMeta } from '#shared/game.ts';
import { SAMPLE_GAMES } from '#shared/report/sample.ts';
import { useKept } from '../../app/screen.ts';
import { type Call, fakeServer, refusal, sampleBox, samplePrint, setCollection, show } from '../../testing.tsx';
import { SearchBox } from './SearchBox.tsx';
import { SearchResults } from './SearchResults.tsx';
import SearchScreen from './SearchScreen.tsx';
import { type SearchWish, useCardSearch } from './search.ts';

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

const Search = ({ onPick = () => {} }: { onPick?: (print: PrintSummary) => void }) => {
  const search = useCardSearch();
  return (
    <>
      <SearchBox search={search} />
      <SearchResults search={search} onPick={onPick} otherwise={<button type="button">Selbst eintragen</button>} />
    </>
  );
};
/** Leaves something behind for the search screen that is shown in its place. */
const KeepingScreen = ({ wish }: { wish: Partial<SearchWish> }) => {
  const [, keep] = useKept<Partial<SearchWish>>('search', {});
  return (
    <button type="button" onClick={() => keep(wish)}>
      Merken
    </button>
  );
};
const SEARCH = 'GET /api/catalog/search';
const asked = ({ url }: Call) => Object.fromEntries(new URL(url, 'http://x').searchParams);

test('typing asks once for the finished word, not for every letter', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [SEARCH]: { prints: [samplePrint({ owned: 2 })], next: null } });
  const onPick = vi.fn();
  show(<Search onPick={onPick} />);
  await screen.findByText('Flammpfote');
  await user.type(screen.getByPlaceholderText('Name, Set oder Nummer'), 'glurak');
  await waitFor(() => expect(asked(server.sent(SEARCH).at(-1)!).q).toBe('glurak'));
  expect(server.sent(SEARCH).length).toBeLessThan(4);
  expect(screen.getByText(', 2 im Besitz')).toBeTruthy();
  await user.click(screen.getByText('Flammpfote'));
  expect(onPick.mock.calls[0]![0].key).toBe(samplePrint().key);
});

test('a price nobody should take at face value is marked in the results as in the collection', async () => {
  const [normal] = samplePrint().variants;
  const estimate = { ...normal!, price: { ...normal!.price, flags: ['estimate' as const] } };
  fakeServer({ [SEARCH]: { prints: [samplePrint({ variants: [estimate] })], next: null } });
  show(<Search />);
  expect((await screen.findByText('Schätzung')).parentElement!.textContent).toBe('4,50\u00a0€Schätzung');
});

test('game and language narrow the results down', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [SEARCH]: { prints: [samplePrint()], next: null } });
  const [first, second] = SAMPLE_GAMES as [GameMeta, GameMeta];
  const japanese = { code: 'ja', name: 'Japan-Ausgabe', short: 'JP' };
  show(<Search />, { games: [first, { ...second, languages: [...second.languages, japanese] }] });
  // A language has the name the first game gives it.
  expect(screen.queryByRole('option', { name: 'Japan-Ausgabe' })).toBe(null);
  await user.selectOptions(screen.getByLabelText('Spiel'), 'Pokémon');
  await user.selectOptions(screen.getByLabelText('Sprache'), 'Japanisch');
  await waitFor(() => expect(asked(server.sent(SEARCH).at(-1)!)).toEqual({ offset: '0', game: 'pokemon', lang: 'ja' }));
});

test('cards and products can be searched for on their own, in every game', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [SEARCH]: { prints: [sampleBox({ owned: 1 })], next: null } });
  show(<Search />);
  const last = () => asked(server.sent(SEARCH).at(-1)!);
  await user.selectOptions(screen.getByLabelText('Art'), 'Produkte');
  await waitFor(() => expect(last()).toEqual({ offset: '0', kind: 'product' }));
  expect(await screen.findByText(', eins im Besitz')).toBeTruthy();
  await user.selectOptions(screen.getByLabelText('Spiel'), 'Pokémon');
  await waitFor(() => expect(last()).toEqual({ offset: '0', kind: 'product', game: 'pokemon' }));
  await user.selectOptions(screen.getByLabelText('Art'), 'Karten');
  await waitFor(() => expect(last()).toEqual({ offset: '0', kind: 'card', game: 'pokemon' }));
});

test('what was not found has the name of what was searched for', async () => {
  const user = userEvent.setup();
  fakeServer({ [SEARCH]: { prints: [], next: null } });
  show(<Search />);
  await user.type(screen.getByPlaceholderText('Name, Set oder Nummer'), 'xyz');
  expect(await screen.findByText(/^Zu „xyz“ gibt es im Katalog nichts\./)).toBeTruthy();
  await user.selectOptions(screen.getByLabelText('Art'), 'Karten');
  expect(await screen.findByText(/^Zu „xyz“ gibt es im Katalog keine Karte\./)).toBeTruthy();
  await user.selectOptions(screen.getByLabelText('Art'), 'Produkte');
  const text = await screen.findByText(/^Zu „xyz“ gibt es im Katalog kein Produkt\./);
  expect(text.textContent).not.toContain('Nummer');
  await user.clear(screen.getByPlaceholderText('Name, Set oder Nummer'));
  expect(await screen.findByText('Dafür gibt es im Katalog noch keine Produkte.')).toBeTruthy();
});

test('a search kept by the version before an update still works without what has been added since', async () => {
  fakeServer({ [SEARCH]: { prints: [], next: null } });
  setCollection([]);
  const before = show(<KeepingScreen wish={{ q: 'xyz', game: '', lang: '', set: '' }} />);
  await userEvent.click(screen.getByRole('button', { name: 'Merken' }));
  before.unmount();
  show(<SearchScreen />);
  expect(await screen.findByText(/^Zu „xyz“ gibt es im Katalog nichts\./)).toBeTruthy();
});

test('a card printed in several languages carries the one that was chosen', async () => {
  const user = userEvent.setup();
  const several = samplePrint({ lang: 'de', langs: ['de', 'ja'] });
  fakeServer({
    [SEARCH]: { prints: [several, samplePrint({ key: 'pokemon/german/other/001', name: 'Glut' })], next: null },
  });
  show(<Search />);
  const row = async (name: string) => (await screen.findByText(name)).closest('li')!;
  expect(within(await row('Flammpfote')).getByText('DE')).toBeTruthy();
  await user.selectOptions(screen.getByLabelText('Sprache'), 'Japanisch');
  await waitFor(async () => expect(within(await row('Flammpfote')).getByText('JP')).toBeTruthy());
  expect(within(await row('Glut')).getByText('DE')).toBeTruthy();
});

test('without a result there is another way, and a failure can be tried again', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [SEARCH]: refusal(500, 'internal', 'Auf dem Server ist ein Fehler aufgetreten.') });
  show(<Search />);
  expect(await screen.findByText('Auf dem Server ist ein Fehler aufgetreten.')).toBeTruthy();
  server.on(SEARCH, { prints: [], next: null });
  await user.click(screen.getByRole('button', { name: /noch einmal|erneut/i }));
  expect(await screen.findByText('Nichts gefunden')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Selbst eintragen' })).toBeTruthy();
});

test('more results that do not arrive are asked for once, and again when somebody wants to', async () => {
  const user = userEvent.setup();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      seen: (entries: { isIntersecting: boolean }[]) => void;
      constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
        this.seen = seen;
      }
      observe() {
        this.seen([{ isIntersecting: true }]);
      }
      disconnect() {}
    },
  );
  const second = samplePrint({ key: 'pokemon/german/testset/002', name: 'Wassertropf' });
  let answer: unknown = refusal(502, 'internal', 'Der Server startet gerade neu.');
  const server = fakeServer({
    [SEARCH]: (call: Call) => (asked(call).offset === '60' ? answer : { prints: [samplePrint()], next: 60 }),
  });
  const asksForMore = () => server.sent(SEARCH).filter((call) => asked(call).offset === '60').length;
  show(<Search />);
  expect(await screen.findByText('Der Server startet gerade neu.')).toBeTruthy();
  expect(screen.getByText('Flammpfote')).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(asksForMore()).toBe(1);
  answer = { prints: [second], next: null };
  await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
  expect(await screen.findByText('Wassertropf')).toBeTruthy();
});

test('without a catalogue it says so instead of claiming that the card does not exist', async () => {
  const job = (state: JobState['state'], message: string | null = null): JobState => ({
    ...{ id: 'catalog:pokemon', state, progress: null, message, finishedAt: null },
  });
  const status = (prints: number, jobs: JobState[]) =>
    ({
      games: [
        { id: 'pokemon', prints },
        { id: 'cyberpunk', prints: 554 },
      ],
      jobs,
    }) as unknown as Status;
  const server = fakeServer({
    [SEARCH]: { prints: [], next: null },
    'GET /api/status': status(0, [job('running')]),
  });
  show(<Search />);
  expect(await screen.findByText(/Die Karten für Pokémon werden noch geladen/)).toBeTruthy();
  expect(screen.queryByText('Nichts gefunden')).toBeNull();
  server.on('GET /api/status', status(0, [job('failed', 'github.com ist nicht erreichbar.')]));
  expect(await screen.findByText(/github\.com ist nicht erreichbar\./, {}, { timeout: 4000 })).toBeTruthy();
  // The other game is complete, so there a card that was not found does not exist.
  await userEvent.selectOptions(screen.getByLabelText('Spiel'), 'Cyberpunk');
  expect(await screen.findByText('Nichts gefunden')).toBeTruthy();
});

test('says that nothing was found only when the server has said so for this text', async () => {
  const user = userEvent.setup();
  const answer = Promise.withResolvers<unknown>();
  fakeServer({
    [SEARCH]: (call: Call) => (asked(call).q === 'glurak' ? answer.promise : { prints: [], next: null }),
  });
  show(<Search />);
  await screen.findByText('Nichts gefunden');
  await user.type(screen.getByPlaceholderText('Name, Set oder Nummer'), 'glurak');
  expect(screen.queryByText('Nichts gefunden')).toBeNull();
  answer.resolve({ prints: [samplePrint()], next: null });
  expect(await screen.findByText('Flammpfote')).toBeTruthy();
});
