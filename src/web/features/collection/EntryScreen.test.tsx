import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import type { CollectionRow } from '#shared/card.ts';
import { sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { queryClient } from '../../app/queries.ts';
import { router, usePlace } from '../../app/router.ts';
import { type Call, fakeServer, refusal, sampleBox, samplePrint, setCollection, show } from '../../testing.tsx';
import EntryScreen from './EntryScreen.tsx';

const PATCH = 'PATCH /api/entries/1';
const REMOVE = 'POST /api/entries/remove';
const print = samplePrint();
const row = sampleRow({ printKey: print.key });

/** Shows the entry of the address, as the app does. */
const Page = () => {
  const { path, key } = usePlace();
  const id = /^\/sammlung\/(.+)$/.exec(path)?.[1];
  return id ? <EntryScreen key={key} id={id} /> : <p>Liste</p>;
};
const server = (rows: CollectionRow[]) => {
  setCollection(rows);
  return fakeServer({ 'GET /api/catalog/print': print, 'POST /api/history': { points: [] } });
};
const saved = (rows: CollectionRow[], removed: number[] = []) => ({ changeId: 5, rows, removed });
const quantity = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Stückzahl' }).value;

beforeEach(() => {
  router.tab('/sammlung');
  router.push('/sammlung/1');
});

describe('an opened product', () => {
  const box = sampleBox();
  const opened = sampleProduct({
    id: 1,
    condition: 'OPENED',
    price: { value: null, origin: null, day: null, flags: [] },
  });

  test('has no price, says why and what a sealed one costs', async () => {
    server([opened]).on('GET /api/catalog/print', box);
    show(<Page />);
    expect(await screen.findByText(/^Der Marktpreis gilt nur für versiegelte Ware\./)).toBeTruthy();
    expect((await screen.findByText('Marktpreis versiegelt')).nextSibling?.textContent).toBe('60,00\u00a0€');
    expect(screen.getByRole('link', { name: /Anderes Produkt zuordnen/ }).textContent).toContain('dieses Produkt');
    expect(screen.getByRole('link', { name: /Seite des Produkts/ }).getAttribute('href')).toBe(
      '/karte/pokemon/products/etb/de',
    );
  });

  test('counts with a price of ones own', async () => {
    const price = { value: 3500, origin: 'own' as const, day: null, flags: [] };
    server([{ ...opened, ownPrice: 3500, price }]).on('GET /api/catalog/print', box);
    show(<Page />);
    expect((await screen.findByText('Marktpreis versiegelt')).nextSibling?.textContent).toBe('60,00\u00a0€');
    expect(screen.queryByText(/gilt nur für versiegelte Ware/)).toBe(null);
  });
});

describe('the number of pieces', () => {
  test('is saved once after three quick taps', async () => {
    const user = userEvent.setup();
    const { sent, on } = server([row]);
    on(PATCH, saved([{ ...row, quantity: 4 }]));
    show(<Page />);
    const more = screen.getByRole('button', { name: 'Eins mehr' });
    for (let tap = 0; tap < 3; tap++) await user.click(more);
    expect(quantity()).toBe('4');
    expect(sent(PATCH)).toHaveLength(0);
    expect(await screen.findByText('Stückzahl auf 4 geändert')).toBeTruthy();
    expect(sent(PATCH).map(({ body }) => body.quantity)).toEqual([4]);
    expect(quantity()).toBe('4');
  });

  test('counts every tap, however late the answers to the taps before arrive', async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const { sent, on } = server([row]);
    on(PATCH, async ({ body }: Call) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      return saved([{ ...row, quantity: body.quantity, updatedAt: `t${body.quantity}` }]);
    });
    show(<Page />);
    for (let tap = 1; tap <= 8; tap++) {
      fireEvent.click(screen.getByRole('button', { name: 'Eins mehr' }));
      await act(() => vi.advanceTimersByTimeAsync(1200));
      expect(quantity()).toBe(String(1 + tap));
    }
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(quantity()).toBe('9');
    expect(sent(PATCH).at(-1)!.body).toEqual({ quantity: 9, seen: 't8' });
  });

  test('goes back when the server refuses', async () => {
    const user = userEvent.setup();
    server([row]).on(PATCH, refusal(500, 'internal', 'Auf dem Server ist ein Fehler aufgetreten.'));
    show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    expect(quantity()).toBe('2');
    expect(await screen.findByText('Auf dem Server ist ein Fehler aufgetreten.')).toBeTruthy();
    expect(quantity()).toBe('1');
  });

  test('is saved at once when the page is left', async () => {
    const user = userEvent.setup();
    const { sent, on } = server([row]);
    on(PATCH, saved([{ ...row, quantity: 2 }]));
    show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    act(() => router.tab('/sammlung'));
    await screen.findByText('Liste');
    await waitFor(() => expect(sent(PATCH).map(({ body }) => body.quantity)).toEqual([2]), { timeout: 300 });
  });

  test('is also saved when it was typed and the page is left without a word', async () => {
    const user = userEvent.setup();
    const { sent, on } = server([row]);
    on(PATCH, saved([{ ...row, quantity: 7 }]));
    show(<Page />);
    const field = screen.getByRole('textbox', { name: 'Stückzahl' });
    await user.clear(field);
    await user.type(field, '7');
    act(() => router.tab('/sammlung'));
    await screen.findByText('Liste');
    await waitFor(() => expect(sent(PATCH).map(({ body }) => body.quantity)).toEqual([7]));
  });

  test('never passes for one of what another device has saved while it was chosen', async () => {
    const user = userEvent.setup();
    const { sent, on } = server([row]);
    on(PATCH, refusal(409, 'conflict', 'Der Eintrag wurde inzwischen geändert.'));
    show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    act(() => setCollection([{ ...row, quantity: 9, updatedAt: '2026-12-29T18:00:00.000Z' }]));
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    act(() => router.tab('/sammlung'));
    await waitFor(() => expect(sent(PATCH)).toHaveLength(1));
    expect(sent(PATCH)[0]!.body).toEqual({ quantity: 3, seen: row.updatedAt });
  });

  test('there and back again needs no request', async () => {
    const user = userEvent.setup();
    const { sent } = server([row]);
    show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    await user.click(screen.getByRole('button', { name: 'Eins weniger' }));
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(sent(PATCH)).toHaveLength(0);
  });
});

test('an edit that merges two entries leads to the one that is left', async () => {
  const user = userEvent.setup();
  const twin = sampleRow({ id: 2, printKey: print.key, condition: 'EX' });
  server([row, twin]).on(PATCH, saved([{ ...twin, quantity: 2 }], [1]));
  show(<Page />);
  await user.click(screen.getByRole('button', { name: 'Bearbeiten' }));
  await user.click(await screen.findByRole('radio', { name: 'EX' }));
  await user.click(screen.getByRole('button', { name: 'Speichern' }));
  await waitFor(() => expect(router.place().path).toBe('/sammlung/2'));
  expect(router.place().sheets).toHaveLength(0);
  expect(quantity()).toBe('2');
  act(() => router.back('/sammlung'));
  expect(await screen.findByText('Liste')).toBeTruthy();
});

describe('deleting', () => {
  test('happens at once, leads back and can be undone', async () => {
    const user = userEvent.setup();
    const { sent, on } = server([row]);
    on(REMOVE, saved([], [1]));
    on('POST /api/changes/5/undo', saved([row]));
    show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(await screen.findByText('Liste')).toBeTruthy();
    expect(sent(REMOVE)[0]!.body).toEqual({ ids: [1] });
    expect(screen.getByText('Flammpfote gelöscht')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(sent('POST /api/changes/5/undo')).toHaveLength(1));
  });

  test('forgets a number that was not saved yet', async () => {
    const user = userEvent.setup();
    const { sent, on } = server([row]);
    on(REMOVE, saved([], [1]));
    show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    await screen.findByText('Liste');
    expect(sent(PATCH)).toHaveLength(0);
  });

  test('drops a number that still had to wait, and its message stays', async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    let answer = (_: unknown) => {};
    const { sent, on } = server([row]);
    on(PATCH, () => new Promise((resolve) => (answer = resolve)));
    on(REMOVE, saved([], [1]));
    show(<Page />);
    for (let tap = 1; tap <= 2; tap++) {
      fireEvent.click(screen.getByRole('button', { name: 'Eins mehr' }));
      await act(() => vi.advanceTimersByTimeAsync(1200));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    on(PATCH, refusal(404, 'not-found', 'Der Eintrag ist nicht mehr in deiner Sammlung.'));
    answer(saved([]));
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByText('Flammpfote gelöscht')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rückgängig' })).toBeTruthy();
    expect(sent(PATCH)).toHaveLength(1);
  });

  test('leads back only as long as the entry is still on screen, but then with all its sheets', async () => {
    const user = userEvent.setup();
    let answer = (_: unknown) => {};
    server([row]).on(REMOVE, () => new Promise((resolve) => (answer = resolve)));
    const { unmount } = show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    await user.click(screen.getByRole('button', { name: 'Bearbeiten' }));
    await screen.findByRole('dialog');
    await act(async () => answer(saved([], [1])));
    expect(await screen.findByText('Liste')).toBeTruthy();
    expect(router.place().sheets).toEqual([]);
    unmount();

    server([row]).on(REMOVE, () => new Promise((resolve) => (answer = resolve)));
    router.push('/sammlung/1');
    show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    act(() => router.push('/mehr'));
    await act(async () => answer(saved([], [1])));
    await screen.findByText('Flammpfote gelöscht');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.place().path).toBe('/mehr');
  });

  test('a refusal keeps the entry on the page', async () => {
    const user = userEvent.setup();
    server([row]).on(REMOVE, refusal(500, 'internal', 'Auf dem Server ist ein Fehler aufgetreten.'));
    show(<Page />);
    await user.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(await screen.findByText('Auf dem Server ist ein Fehler aufgetreten.')).toBeTruthy();
    expect(router.place().path).toBe('/sammlung/1');
    expect(screen.getByRole('heading', { name: 'Flammpfote' })).toBeTruthy();
  });
});

describe('value', () => {
  test('counts all pieces and names one piece, the own price and the gain', () => {
    server([
      {
        ...row,
        quantity: 3,
        paid: 400,
        paidOn: '2026-05-02',
        ownPrice: 1000,
        price: { ...row.price, value: 1000, origin: 'own' },
      },
    ]);
    show(<Page />);
    expect(screen.getByText('30,00 €')).toBeTruthy();
    expect(screen.getByText(/3 × 10,00 €/)).toBeTruthy();
    expect(screen.getByText(/Eigener Preis/)).toBeTruthy();
    expect(screen.getByText(/\+18,00 €/)).toBeTruthy();
    expect(screen.getByText('4,00 € je Stück')).toBeTruthy();
    expect(screen.getByText('02.05.2026')).toBeTruthy();
  });

  test('the market price of a graded card says that it is not for those, an own one does not', () => {
    const graded = { ...row, grader: 'PSA', grade: '9' };
    server([graded, { ...graded, id: 2, ownPrice: 9000, price: { ...row.price, value: 9000, origin: 'own' } }]);
    const hint = 'Der Marktpreis gilt für ungegradete Karten, ein eigener Preis hat Vorrang.';
    show(<Page />);
    expect(screen.getByText(hint)).toBeTruthy();
    act(() => router.push('/sammlung/2'));
    expect(screen.getByText(/^Eigener Preis/)).toBeTruthy();
    expect(screen.queryByText(hint)).toBe(null);
  });

  test('a card without a price has neither value nor gain', () => {
    server([{ ...row, paid: 400, price: { value: null, origin: null, day: null, flags: [] } }]);
    const { container } = show(<Page />);
    expect(screen.getByText('kein Preis')).toBeTruthy();
    expect(screen.queryByText(/gegenüber dem Kaufpreis/)).toBe(null);
    expect(container.textContent).not.toContain('0,00');
  });

  test('days without a price are missing in the history instead of being worth nothing', async () => {
    const { on } = server([row]);
    on('POST /api/history', {
      points: [
        { day: '2026-12-20', value: 0, quantity: 1, withoutPrice: 1 },
        { day: '2026-12-21', value: 480, quantity: 1, withoutPrice: 0 },
        { day: '2026-12-29', value: 500, quantity: 1, withoutPrice: 0 },
      ],
    });
    show(<Page />);
    const chart = await screen.findByRole('slider', { name: 'Wertverlauf' });
    expect(chart.getAttribute('aria-valuemax')).toBe('1');
  });

  test('the history stays while it cannot be loaded again', async () => {
    const { on, sent } = server([row]);
    on('POST /api/history', {
      points: [
        { day: '2026-12-21', value: 480, quantity: 1, withoutPrice: 0 },
        { day: '2026-12-29', value: 500, quantity: 1, withoutPrice: 0 },
      ],
    });
    show(<Page />);
    await screen.findByRole('slider', { name: 'Wertverlauf' });
    on('POST /api/history', refusal(502, 'internal', 'Nicht erreichbar.'));
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['history'] });
      // Only then does the screen hear of it.
      await new Promise((resolve) => setTimeout(resolve));
    });
    expect(sent('POST /api/history')).toHaveLength(2);
    expect(screen.getByRole('slider', { name: 'Wertverlauf' })).toBeTruthy();
  });
});

test('a card entered by hand has no page in the catalogue', () => {
  const { sent } = server([{ ...row, printKey: 'manual/abc', variant: 'Standard', variantKey: 'standard' }]);
  show(<Page />);
  expect(screen.queryByRole('link', { name: 'Seite der Karte' })).toBe(null);
  expect(screen.queryByRole('button', { name: 'Noch ein Exemplar' })).toBe(null);
  expect(screen.getByRole('link', { name: /Andere Karte zuordnen/ }).getAttribute('href')).toBe('/suchen/fuer/1');
  expect(screen.getByRole('button', { name: 'Löschen' })).toBeTruthy();
  expect(sent('GET /api/catalog/print')).toHaveLength(0);
});

test('the own photo can be looked at instead of the catalogue picture', async () => {
  const user = userEvent.setup();
  server([{ ...row, image: 'bild', photo: 'foto-1.jpg' }]);
  show(<Page />);
  const shown = () =>
    screen
      .getByRole('button', { name: /vergrößern/ })
      .querySelector('img')!
      .getAttribute('src');
  expect(shown()).toContain('/api/img/pokemon/');
  await user.click(screen.getByRole('radio', { name: 'Dein Foto' }));
  expect(shown()).toBe('/api/photos/foto-1.jpg');
  await user.click(screen.getByRole('radio', { name: 'Katalog' }));
});

test('an entry that is not there says so', async () => {
  const user = userEvent.setup();
  server([sampleRow({ id: 2 })]);
  show(<Page />);
  expect(screen.getByText('Diesen Eintrag gibt es nicht mehr')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Zur Sammlung' }));
  expect(await screen.findByText('Liste')).toBeTruthy();
});
