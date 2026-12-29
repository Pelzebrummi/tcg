import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { addDays } from '#shared/days.ts';
import { SAMPLE_DAY, sampleRow } from '#shared/report/sample.ts';
import { router } from '../../app/router.ts';
import { fakeServer, refusal, setCollection, show } from '../../testing.tsx';
import { readReportPath } from '../reports/link.ts';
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
  const config = readReportPath(missing.getAttribute('href')!.split('/').at(-1)!);
  expect(config!.filters).toEqual([{ field: 'price', op: 'known', known: false }]);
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
  expect(readReportPath(path.split('/').at(-1)!)).toMatchObject({
    filters: [{ field: 'lang', op: 'in', values: ['ja'] }],
    groupBy: ['set'],
  });
});

test('works without the history and keeps new cards apart from gains', async () => {
  const user = userEvent.setup();
  const today = new Date().toISOString();
  const server = fakeServer({ 'POST /api/history': refusal(500, 'internal', 'Fehler') });
  setCollection([...rows, sampleRow({ id: 4, name: 'Neu', price: price(2000), addedAt: today })]);
  const first = show(<OverviewScreen />);
  expect((await screen.findAllByText('100,00 €'))[0]!.tagName).toBe('P');
  first.unmount();
  const day = today.slice(0, 10);
  server.on('POST /api/history', {
    points: [
      { day: addDays(day, -10), value: 7500, quantity: 6, withoutPrice: 2 },
      { day, value: 10_000, quantity: 7, withoutPrice: 2 },
    ],
  });
  show(<OverviewScreen />);
  await user.click(await screen.findByRole('button', { name: '30 Tage' }));
  await waitFor(() => expect(screen.getByText('+25,00 €', { exact: false })).toBeTruthy());
  expect(screen.getByText('Neue Karten +20,00 €, vorhandene +5,00 €')).toBeTruthy();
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

test('an empty collection leads to the first card and shows what is still being fetched', async () => {
  const user = userEvent.setup();
  fakeServer({
    'GET /api/status': {
      version: '1',
      games: [
        { id: 'pokemon', prints: 0, catalogDay: null, priceDay: null, notes: [] },
        { id: 'cyberpunk', prints: 554, catalogDay: SAMPLE_DAY, priceDay: SAMPLE_DAY, notes: [] },
      ],
      recognition: { state: 'downloading', progress: 0.43, message: null },
      jobs: [
        {
          id: 'catalog:pokemon',
          label: '',
          state: 'running',
          progress: 0.1,
          message: null,
          startedAt: null,
          finishedAt: null,
        },
      ],
      backupDay: null,
      warnings: [],
    },
  });
  setCollection([]);
  show(<OverviewScreen />);
  expect(await screen.findByText(/wird geladen 10/)).toBeTruthy();
  expect(screen.getByText('554 Karten')).toBeTruthy();
  expect(screen.getByText(/wird geladen 43/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Karte scannen' }));
  expect(router.place().path).toBe('/scannen');
});
