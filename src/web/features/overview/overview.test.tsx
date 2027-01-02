import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import type { HistoryPoint, JobState, Status, ValueChange } from '#shared/api.ts';
import { addDays, dayOf } from '#shared/days.ts';
import { SAMPLE_DAY, sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { historyQuery, queryClient } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { fakeServer, refusal, setCollection, show } from '../../testing.tsx';
import { readViewPath } from '../reports/link.ts';
import OverviewScreen from './OverviewScreen.tsx';

const price = (value: number | null) => ({ value, origin: 'cardmarket' as const, day: SAMPLE_DAY, flags: [] });
const rows = [
  sampleRow({ id: 1, quantity: 3, price: price(1000), change30: 100 }),
  sampleRow({ id: 2, name: 'Teuer', quantity: 1, price: price(5000), change30: -900, lang: 'ja' }),
  sampleRow({ id: 3, name: 'Ohne', quantity: 2, price: price(null), change30: null }),
];

test('shows the value of all pieces and names the cards it does not contain', async () => {
  fakeServer({ 'POST /api/history': { points: [] } });
  setCollection(rows);
  show(<OverviewScreen />);
  expect((await screen.findAllByText('80,00 €'))[0]!.tagName).toBe('P');
  expect(screen.getByText('6 Karten', { exact: false })).toBeTruthy();
  const missing = screen.getByRole('link', { name: '2 ohne Preis' });
  const config = readViewPath(missing.getAttribute('href')!)?.config;
  expect(config!.filters).toEqual([{ field: 'price', op: 'known', known: false }]);
});

test('says what cards and products are worth each, as long as there are both, and leads to them', async () => {
  fakeServer({ 'POST /api/history': { points: [] } });
  const box = sampleProduct({ id: 4, change30: 500 });
  const display = sampleProduct({ id: 5, product: 'display' });
  setCollection([...rows, box, display]);
  show(<OverviewScreen />);
  expect((await screen.findAllByText('200,00 €'))[0]!.tagName).toBe('P');
  expect(screen.getByText('6 Karten und 2 Produkte', { exact: false })).toBeTruthy();
  const shares = () => screen.queryAllByRole('link', { name: /^(Karten|Produkte) / });
  expect(shares().map(({ textContent }) => textContent)).toEqual(['Karten 80,00\u00a0€', 'Produkte 120,00\u00a0€']);
  const configs = shares().map((link) => readViewPath(link.getAttribute('href')!)!.config);
  expect(configs.map(({ filters }) => filters)).toEqual([
    [{ field: 'kind', op: 'in', values: ['card'] }],
    [{ field: 'kind', op: 'in', values: ['product'] }],
  ]);
  // The name of a product says already what it is.
  const movers = screen.getByText('Größte Veränderungen').closest('section')!;
  const ofBox = [...movers.querySelectorAll('li')].find(({ textContent }) => textContent!.includes('Testset Top'))!;
  expect(ofBox.textContent!.match(/Top-Trainer-Box/g)).toHaveLength(1);
  expect(ofBox.textContent).toContain('Versiegelt');
  act(() => setCollection(rows));
  await waitFor(() => expect(shares()).toEqual([]));
  expect(screen.getByText('6 Karten', { exact: false })).toBeTruthy();
  act(() => setCollection([box]));
  expect(await screen.findByText('1 Produkt', { exact: false })).toBeTruthy();
  expect(shares()).toEqual([]);
});

test('says how much of the value is only an estimate, like a report', async () => {
  fakeServer({ 'POST /api/history': { points: [] } });
  const estimate = { ...price(1000), flags: ['estimate' as const] };
  setCollection([sampleRow({ id: 1, quantity: 3, price: estimate }), sampleRow({ id: 2, price: price(5000) })]);
  show(<OverviewScreen />);
  expect(await screen.findByText('30,00 € davon sind geschätzt')).toBeTruthy();
  act(() => setCollection([sampleRow({ id: 2, price: price(5000) })]));
  await waitFor(() => expect(screen.queryByText(/geschätzt/)).toBe(null));
  act(() => setCollection([sampleRow({ id: 1, price: estimate })]));
  expect(await screen.findByText('Alle Preise sind geschätzt')).toBeTruthy();
});

test('names the day of the oldest prices, as the page "Mehr" does, however new those of single cards are', async () => {
  const today = dayOf(new Date());
  const [pokemon, cyberpunk] = firstStart.games.map((game) => ({ ...game, priceDay: today }));
  const games = [{ ...pokemon!, priceDay: addDays(today, -1) }, cyberpunk!];
  fakeServer({ 'POST /api/history': { points: [] }, 'GET /api/status': { ...firstStart, games } });
  setCollection(rows.map((row) => ({ ...row, price: { ...row.price, day: today } })));
  show(<OverviewScreen />);
  expect(await screen.findByText('Preise von gestern')).toBeTruthy();
});

test('puts the largest movements first, up or down, for all pieces of an entry', async () => {
  fakeServer({ 'POST /api/history': { points: [] } });
  setCollection(rows);
  show(<OverviewScreen />);
  const movers = (await screen.findByText('Größte Veränderungen')).closest('section')!;
  const items = [...movers.querySelectorAll('li')].map((item) => item.textContent);
  expect(items).toHaveLength(2);
  expect(items[0]).toContain('Teuer');
  expect(items[0]).toContain('-9,00');
  expect(items[1]).toContain('+3,00');
});

test('a bar opens the evaluation of exactly its cards', async () => {
  const user = userEvent.setup();
  fakeServer({ 'POST /api/history': { points: [] } });
  setCollection(rows);
  show(<OverviewScreen />);
  await user.click(await screen.findByRole('button', { name: 'Sprachen' }));
  await user.click(screen.getByRole('button', { name: /Japanisch/ }));
  const { path } = router.place();
  expect(readViewPath(path)?.config).toMatchObject({
    filters: [{ field: 'lang', op: 'in', values: ['ja'] }],
    groupBy: ['set'],
  });
});

test('tells what prices did apart from what came and went and from own corrections', async () => {
  const user = userEvent.setup();
  const day = dayOf(new Date());
  const point = { quantity: 6, withoutPrice: 2 };
  const server = fakeServer({
    'POST /api/history': {
      points: [
        { day: addDays(day, -10), value: 7500, ...point },
        { day, value: 8000, ...point },
      ],
    },
    'GET /api/history/change': { byPrices: -1500, byPieces: 2000, byEdits: 0 },
  });
  setCollection(rows);
  show(<OverviewScreen />);
  await user.click(await screen.findByRole('button', { name: '30 Tage' }));
  const partsShown = async () => {
    const { children } = (await screen.findByText(/^Preise [+-]/)).parentElement!;
    return [...children].map((part) => part.textContent!.replace(/\s/g, ' '));
  };
  expect(await partsShown()).toEqual(['Preise -15,00 €,', 'Zu- und Abgänge +20,00 €']);
  expect(server.sent('GET /api/history/change')[0]!.url).toBe(`/api/history/change?from=${addDays(day, -10)}`);
  // One card more. Until the next answer the parts would not add up to what is shown.
  act(() => setCollection([...rows, sampleRow({ id: 4, price: price(300) })]));
  await waitFor(() => expect(screen.getByText('+8,00 €', { exact: false })).toBeTruthy());
  expect(screen.queryByText(/Zu- und Abgänge/)).toBeNull();
  const partsAre = async (parts: ValueChange) => {
    server.on('GET /api/history/change', parts);
    await act(() => queryClient.invalidateQueries({ queryKey: historyQuery(null).queryKey.slice(0, 1) }));
  };
  await partsAre({ byPrices: 500, byPieces: 0, byEdits: 300 });
  expect(await partsShown()).toEqual(['Preise +5,00 €,', 'Korrekturen +3,00 €']);
  await partsAre({ byPrices: 800, byPieces: 0, byEdits: 0 });
  await waitFor(() => expect(screen.queryByText(/Korrekturen/)).toBeNull());
});

test('the history has its place before it arrives, also on the first day', async () => {
  const { promise, resolve } = Promise.withResolvers<{ points: HistoryPoint[] }>();
  fakeServer({ 'POST /api/history': () => promise });
  setCollection(rows);
  show(<OverviewScreen />);
  const place = screen.getByText('Wird geladen …').parentElement!;
  resolve({ points: [] });
  expect(await within(place).findByText(/beginnt heute/)).toBeTruthy();
  expect(screen.queryByText('Wird geladen …')).toBeNull();
});

test('a history that cannot be fetched is not taken for one that begins today', async () => {
  const user = userEvent.setup();
  const day = dayOf(new Date());
  const server = fakeServer({ 'POST /api/history': refusal(500, 'internal', 'Fehler') });
  setCollection(rows);
  show(<OverviewScreen />);
  expect((await screen.findAllByText('80,00 €'))[0]!.tagName).toBe('P');
  const again = await screen.findByRole('button', { name: 'Erneut versuchen' });
  expect(screen.queryByText(/beginnt heute/)).toBeNull();
  server.on('POST /api/history', { points: [{ day, value: 8000, quantity: 6, withoutPrice: 2 }] });
  await user.click(again);
  expect(await screen.findByText(/beginnt heute/)).toBeTruthy();
});

test('after a gap the line starts with the last value before it', async () => {
  const user = userEvent.setup();
  const day = new Date().toISOString().slice(0, 10);
  const point = { quantity: 6, withoutPrice: 2 };
  fakeServer({
    'POST /api/history': {
      points: [
        { day: addDays(day, -300), value: 5000, ...point },
        { day: addDays(day, -44), value: 7500, ...point },
        { day, value: 8000, ...point },
      ],
    },
  });
  setCollection(rows);
  show(<OverviewScreen />);
  await user.click(await screen.findByRole('button', { name: '30 Tage' }));
  await waitFor(() => expect(screen.getByText('+5,00 €', { exact: false })).toBeTruthy());
  expect(screen.queryByText(/Der Verlauf beginnt heute/)).toBeNull();
});

const job = (
  id: string,
  state: JobState['state'],
  progress: number | null,
  message: string | null = null,
): JobState => ({ id, state, progress, message, finishedAt: null });
/** A new server on which the first catalogue is on its way. */
const firstStart: Status = {
  version: '1',
  games: [
    { id: 'pokemon', prints: 0, products: 0, catalogDay: null, priceDay: null, notes: [] },
    { id: 'cyberpunk', prints: 554, products: 0, catalogDay: SAMPLE_DAY, priceDay: SAMPLE_DAY, notes: [] },
  ],
  recognition: { state: 'downloading', progress: 0.43, message: null },
  jobs: [
    job('catalog:pokemon', 'running', 0.1),
    job('prices:pokemon', 'waiting', null),
    job('assets', 'running', 0.43),
  ],
  backupDay: null,
  danger: null,
  warnings: [],
};
const lineOf = (title: string) => screen.getByText(title).closest('li')!.textContent!.replaceAll('\u00a0', ' ');

test('an empty collection leads to the first card and shows what is still being fetched', async () => {
  const user = userEvent.setup();
  fakeServer({ 'GET /api/status': firstStart });
  setCollection([]);
  show(<OverviewScreen />);
  await screen.findByText('Wird eingerichtet');
  expect(lineOf('Karten für Pokémon')).toContain('wird geladen 10 %');
  expect(lineOf('Karten für Cyberpunk')).toContain('554 Karten');
  expect(lineOf('Preise')).toContain('wartet');
  expect(lineOf('Kartenerkennung')).toContain('wird geladen 43 %');
  await user.click(screen.getByRole('button', { name: 'Karte scannen' }));
  expect(router.place().path).toBe('/scannen');
});

test('what could not be fetched gives its reason instead of loading for ever', async () => {
  const reason = 'github.com ist nicht erreichbar.';
  fakeServer({
    'GET /api/status': {
      ...firstStart,
      games: firstStart.games.map((game) => ({ ...game, prints: 554, products: 0, priceDay: null })),
      recognition: { state: 'missing', progress: null, message: null },
      jobs: [
        job('prices:pokemon', 'waiting', null),
        job('prices:cyberpunk', 'failed', null, 'tcgcsv.com ist nicht erreichbar.'),
        job('assets', 'failed', null, reason),
      ],
    },
  });
  setCollection([]);
  show(<OverviewScreen />);
  await screen.findByText('Wird eingerichtet');
  expect(lineOf('Kartenerkennung')).toContain(reason);
  expect(lineOf('Preise')).toContain('tcgcsv.com ist nicht erreichbar.');
});

test('what threatens the whole collection stands before everything else, with and without cards', async () => {
  const danger = 'Beim nächsten Neustart des Servers ist alles weg.';
  fakeServer({ 'GET /api/status': { ...firstStart, danger }, 'POST /api/history': { points: [] } });
  setCollection([]);
  show(<OverviewScreen />);
  const isBefore = (other: Element) =>
    Boolean(screen.getByText(danger).compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING);
  await screen.findByText(danger);
  expect(isBefore(screen.getByText('Noch keine Karten'))).toBe(true);
  act(() => setCollection(rows));
  expect(isBefore((await screen.findAllByText('80,00 €'))[0]!)).toBe(true);
});
