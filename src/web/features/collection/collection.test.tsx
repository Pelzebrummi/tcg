import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import type { CollectionRow } from '#shared/card.ts';
import { cardsText } from '#shared/counts.ts';
import { formatMoney } from '#shared/money.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { reportFields } from '#shared/report/fields.ts';
import { runReport } from '#shared/report/run.ts';
import { SAMPLE_GAMES, sampleRow, sampleRows } from '#shared/report/sample.ts';
import { router } from '../../app/router.ts';
import { usePreference } from '../../app/screen.ts';
import { type Call, fakeServer, refusal, setCollection, show } from '../../testing.tsx';
import { GRADED_NOTE } from '../../ui/Price.tsx';
import type { Arrangement } from './arrange.ts';
import CollectionScreen from './CollectionScreen.tsx';

const { happyDOM } = window as unknown as { happyDOM: { setViewport(size: { width: number; height: number }): void } };

interface Setting {
  width?: number;
  arrangement?: Partial<Arrangement>;
}

/** The screen as it is when one opens it anew, on the desktop if nothing else is said. */
const open = (rows: CollectionRow[], { width = 1100, arrangement = {} }: Setting = {}) => {
  happyDOM.setViewport({ width, height: 800 });
  onTestFinished(() => happyDOM.setViewport({ width: 1024, height: 768 }));
  act(() => router.replace('/sammlung'));
  const { result } = renderHook(() => usePreference<Partial<Arrangement>>('collection', {}));
  act(() => result.current[1](arrangement));
  setCollection(rows);
  return show(<CollectionScreen />);
};
const PHONE = 402;

const FIELDS = reportFields(SAMPLE_GAMES);
/** What the report engine makes of the same cards. */
const report = (rows: CollectionRow[], changes: Partial<ReportConfig> = {}) => {
  const usual: ReportConfig = { search: '', filters: [], groupBy: ['set'], sort: [], columns: [] };
  return runReport(rows, { ...usual, sort: [{ field: 'value', dir: 'desc' }], ...changes }, FIELDS);
};
const idsOf = ({ rows, groups }: ReturnType<typeof report>) =>
  (groups.length > 0 ? groups.flatMap((group) => group.rows) : rows).map(({ id }) => id);

const tableIds = () => [...document.querySelectorAll('tr[id^="karte-"]')].map(({ id }) => Number(id.slice(6)));
const chosenIds = () => [...document.querySelectorAll('tr[aria-selected="true"]')].map(({ id }) => Number(id.slice(6)));
const row = (id: number) => document.getElementById(`karte-${id}`)!;
const summary = () => document.querySelector('p')!.textContent;
const summaryOf = ({ totals: { pieces, value, withoutPrice } }: ReturnType<typeof report>) =>
  value === null
    ? `${cardsText(pieces)}kein Preis`
    : [cardsText(pieces), formatMoney(value), withoutPrice && `${withoutPrice} ohne Preis`].filter(Boolean).join('');
const bar = () => screen.getByRole('region', { name: 'Auswahl' });
const press = (key: string, more: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement!, { key, ...more });

/** Few enough to be drawn all at once, and some of them without a price. */
const few = sampleRows(24, 3).map((card, at) =>
  at % 7 === 0 ? { ...card, price: { ...card.price, value: null, origin: null } } : card,
);

describe('the cards on screen', () => {
  test('are those of the report with the same figures, whatever is searched or filtered', async () => {
    open(few);
    expect(tableIds()).toEqual(idsOf(report(few)));
    expect(summary()).toBe(summaryOf(report(few)));

    fireEvent.click(screen.getByRole('button', { name: /ohne Preis$/ }));
    const filters = [{ field: 'price', op: 'known', known: false } as const];
    await waitFor(() => expect(tableIds()).toEqual(idsOf(report(few, { filters }))));
    expect(tableIds().length).toBeGreaterThan(0);
    expect(summary()).toBe(summaryOf(report(few, { filters })));

    fireEvent.click(screen.getByRole('button', { name: /entfernen$/ }));
    const search = few[0]!.name.slice(0, 5);
    await userEvent.type(screen.getByRole('searchbox'), search);
    await waitFor(() => expect(tableIds()).toEqual(idsOf(report(few, { search }))));
    expect(summary()).toBe(summaryOf(report(few, { search })));
  });

  test('of a folded group disappear, its divider and the figures stay, also after coming back', async () => {
    const { unmount } = open(few);
    const { groups, totals } = report(few);
    const [first, ...others] = groups;
    const head = screen.getByRole('button', { name: first!.label });
    fireEvent.click(head);
    expect(tableIds()).toEqual(others.flatMap((group) => group.rows.map(({ id }) => id)));
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(head.closest('tr')!.textContent).toContain(formatMoney(first!.totals.value!));
    expect(summary()).toContain(cardsText(totals.pieces));

    unmount();
    show(<CollectionScreen />);
    expect(screen.getByRole('button', { name: first!.label }).getAttribute('aria-expanded')).toBe('false');
    // What a search finds is never hidden in a folded group.
    await userEvent.type(screen.getByRole('searchbox'), first!.rows[0]!.name);
    await waitFor(() => expect(row(first!.rows[0]!.id)).toBeTruthy());
  });

  test('sort by a click on a head, and the other way round by the next one', () => {
    open(few);
    const head = (name: string) => screen.getByRole('columnheader', { name: new RegExp(`^${name}`) });
    const click = (name: string) => fireEvent.click(within(head(name)).getByRole('button'));
    expect(head('Wert').getAttribute('aria-sort')).toBe('descending');
    click('Name');
    expect(tableIds()).toEqual(idsOf(report(few, { sort: [{ field: 'name', dir: 'asc' }] })));
    expect(head('Name').getAttribute('aria-sort')).toBe('ascending');
    expect(head('Wert').getAttribute('aria-sort')).toBe(null);
    click('Name');
    expect(tableIds()).toEqual(idsOf(report(few, { sort: [{ field: 'name', dir: 'desc' }] })));
    // Amounts begin with the highest.
    click('Preis');
    expect(tableIds()).toEqual(idsOf(report(few, { sort: [{ field: 'price', dir: 'desc' }] })));
  });

  test('need no column for what the dividers say', () => {
    const { unmount } = open(few);
    expect(screen.queryByRole('columnheader', { name: /^Set/ })).toBe(null);
    unmount();
    open(few, { arrangement: { groupBy: null } });
    expect(screen.getByRole('columnheader', { name: /^Set/ })).toBeTruthy();
    expect(tableIds()).toEqual(idsOf(report(few, { groupBy: [] })));
  });

  test('show on the phone what all pieces are worth, and when that is only an estimate', () => {
    const price = { ...sampleRow().price, value: 200, flags: ['estimate' as const] };
    open([sampleRow({ quantity: 3, price }), sampleRow({ id: 2, price: { ...price, value: null, origin: null } })], {
      width: PHONE,
    });
    const [dear, unknown] = within(document.querySelector('section')!).getAllByRole('listitem');
    expect(dear!.textContent).toContain(formatMoney(600));
    expect(dear!.textContent).toContain(`3 × ${formatMoney(200)}`);
    expect(dear!.textContent).toContain('Schätzung');
    expect(unknown!.textContent).toContain('kein Preis');
  });

  test('show on the phone what they are sorted by, next to the value and the pieces', () => {
    const cards = [1000, 5000].map((change30, at) => sampleRow({ id: at + 1, quantity: 2, change30 }));
    open(cards, { width: PHONE, arrangement: { sort: { field: 'change30', dir: 'desc' } } });
    const [first] = within(document.querySelector('section')!).getAllByRole('listitem');
    for (const text of ['10,00', '2 × 5,00', '+100,00']) expect(first!.textContent).toContain(text);
  });
});

test('an empty collection leads to scanning and searching', () => {
  open([]);
  expect(screen.queryByRole('searchbox')).toBe(null);
  expect(screen.getByRole('button', { name: 'Karte scannen' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Ohne Foto suchen' }));
  expect(router.place().path).toBe('/suchen');
});

test('when nothing fits, the filters can be removed', async () => {
  open(few);
  await userEvent.type(screen.getByRole('searchbox'), 'gibt es nicht');
  fireEvent.click(await screen.findByText('Suche leeren'));
  await waitFor(() => expect(tableIds()).toHaveLength(few.length));
});

describe('several cards', () => {
  test('are chosen one by one, as a range or all together, and the back gesture ends it', async () => {
    open(few);
    const ids = tableIds();
    const box = (at: number) => within(row(ids[at]!)).getByRole('checkbox');
    fireEvent.click(box(1));
    expect(chosenIds()).toEqual([ids[1]]);
    fireEvent.click(box(5), { shiftKey: true });
    expect(chosenIds()).toEqual(ids.slice(1, 6));
    fireEvent.click(row(ids[3]!), { ctrlKey: true });
    fireEvent.click(row(ids[9]!), { ctrlKey: true });
    expect(chosenIds()).toEqual([ids[1], ids[2], ids[4], ids[5], ids[9]]);
    const { pieces, value } = report(few.filter(({ id }) => chosenIds().includes(id))).totals;
    expect(bar().textContent).toContain(`${cardsText(pieces)} ${formatMoney(value!)}`);

    press('a', { ctrlKey: true });
    expect(chosenIds()).toEqual(ids);
    act(() => router.back('/'));
    await waitFor(() => expect(chosenIds()).toEqual([]));
    expect(router.place().path).toBe('/sammlung');
  });

  test('are edited in one go and one step takes it back', async () => {
    const rows = sampleRows(200, 5).map((card) => ({ ...card, location: null }));
    const server = fakeServer({
      'PATCH /api/entries': ({ body }: Call) => ({
        changeId: 5,
        rows: rows.filter(({ id }) => body.ids.includes(id)).map((card) => ({ ...card, ...body.patch })),
        removed: [],
      }),
      'POST /api/changes/5/undo': { changeId: 6, rows, removed: [] },
    });
    open(rows);
    press('a', { ctrlKey: true });
    fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
    const save = await screen.findByRole('button', { name: 'Speichern' });
    expect(save).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('switch', { name: 'Lagerort' }));
    fireEvent.change(screen.getByLabelText('Neuer Lagerort'), { target: { value: 'Ordner 9' } });
    fireEvent.click(save);

    await screen.findByText(`${cardsText(report(rows).totals.pieces)} geändert`);
    const [change, ...more] = server.sent('PATCH /api/entries');
    expect(more).toEqual([]);
    // Only what was switched on changes.
    expect(change!.body.patch).toEqual({ location: 'Ordner 9' });
    expect(new Set(change!.body.ids)).toEqual(new Set(rows.map(({ id }) => id)));
    expect(within(row(tableIds()[0]!)).getByText('Ordner 9')).toBeTruthy();
    await waitFor(() => expect(router.place().sheets).toEqual([]));

    fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
    await waitFor(() => expect(within(row(tableIds()[0]!)).queryByText('Ordner 9')).toBe(null));
    expect(server.sent('POST /api/changes/5/undo')).toHaveLength(1);
  });
});

test('a form for several cards that was closed too early comes back with the same cards', async () => {
  fakeServer();
  open(few);
  fireEvent.click(within(row(tableIds()[1]!)).getByRole('checkbox'));
  fireEvent.click(within(row(tableIds()[2]!)).getByRole('checkbox'));
  fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
  fireEvent.click(await screen.findByRole('switch', { name: 'Lagerort' }));
  fireEvent.change(screen.getByLabelText('Neuer Lagerort'), { target: { value: 'Ordner 9' } });
  const title = screen.getByRole('dialog').textContent.split(' bearbeiten')[0];
  // The selection ends as well.
  act(() => router.closeSheet(2));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  fireEvent.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  expect((await screen.findByLabelText<HTMLInputElement>('Neuer Lagerort')).value).toBe('Ordner 9');
  expect(screen.getByRole('dialog').textContent).toContain(`${title} bearbeiten`);
  expect(title).toMatch(/^\d+ Karten$/);

  // Also when the form is open for others by then.
  act(() => router.closeSheet());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  fireEvent.click(within(row(tableIds()[0]!)).getByRole('checkbox'));
  fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
  await screen.findByRole('switch', { name: 'Lagerort' });
  fireEvent.click(screen.getByRole('button', { name: 'Zurückholen' }));
  expect((await screen.findByLabelText<HTMLInputElement>('Neuer Lagerort')).value).toBe('Ordner 9');
  expect(screen.getByRole('dialog').textContent).toContain(`${title} bearbeiten`);
});

test('a form for several cards cannot be changed while it is saving', async () => {
  fakeServer({ 'PATCH /api/entries': () => new Promise(() => {}) });
  open(few);
  press('a', { ctrlKey: true });
  fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
  const more = await screen.findByRole('switch', { name: 'Notiz' });
  fireEvent.click(screen.getByRole('switch', { name: 'Lagerort' }));
  expect(more.closest('[inert]')).toBe(null);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Speichern' }));
  await waitFor(() => expect(more.closest('[inert]')).toBeTruthy());
});

test('whoever marks several cards as graded learns that the market price is not for those', async () => {
  const user = userEvent.setup();
  fakeServer();
  open(few);
  press('a', { ctrlKey: true });
  fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
  await user.click(await screen.findByRole('switch', { name: 'Grading' }));
  expect(screen.queryByText(GRADED_NOTE)).toBe(null);
  await user.selectOptions(screen.getByLabelText('Gegradet von'), 'PSA');
  expect(screen.getByText(GRADED_NOTE)).toBeTruthy();
});

test('one types at once into the field a switch has brought up, but a phone keeps its keyboard away', async () => {
  const user = userEvent.setup();
  fakeServer();
  open(few.map((card) => ({ ...card, location: 'Ordner Blau' })));
  press('a', { ctrlKey: true });
  fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
  await user.click(await screen.findByRole('switch', { name: 'Lagerort' }));
  await user.keyboard('Ordner Gelb');
  expect(screen.getByLabelText<HTMLInputElement>('Neuer Lagerort').value).toBe('Ordner Gelb');
  await user.click(screen.getByRole('switch', { name: 'Zustand' }));
  expect(document.activeElement).toBe(screen.getByRole('radio', { checked: true }));

  const touch = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
  await user.click(screen.getByRole('switch', { name: 'Notiz' }));
  expect(document.activeElement).toBe(screen.getByRole('switch', { name: 'Notiz' }));
  touch.mockRestore();
});

describe('without the detour over its page', () => {
  const card = sampleRow({ quantity: 2 });
  /** Presses an action of the first card. */
  const swipe = (name: string) => fireEvent.click(screen.getAllByText(name)[0]!);

  test('a card gets one more piece, and loses it again when that cannot be saved', async () => {
    let refuse = () => {};
    const server = fakeServer({
      'PATCH /api/entries/1': () =>
        new Promise((done) => {
          refuse = () => done(refusal(500, 'internal', 'Speichern nicht möglich.'));
        }),
    });
    open([card], { width: PHONE });
    swipe('Noch eine');
    expect(await screen.findByText('3 × 5,00 €')).toBeTruthy();
    expect(server.sent('PATCH /api/entries/1')[0]!.body).toMatchObject({ quantity: 3 });
    act(refuse);
    expect(await screen.findByText('Speichern nicht möglich.')).toBeTruthy();
    expect(screen.getByText('2 × 5,00 €')).toBeTruthy();
  });

  test('a card is deleted at once and comes back with one step', async () => {
    const other = sampleRow({ id: 2, name: 'Bleibt' });
    const server = fakeServer({
      'POST /api/entries/remove': { changeId: 7, rows: [], removed: [1] },
      'POST /api/changes/7/undo': { changeId: 8, rows: [card], removed: [] },
    });
    open([other, card], { width: PHONE });
    swipe('Löschen');
    // Without waiting for the server.
    expect(screen.queryByText('Flammpfote')).toBe(null);
    expect(screen.getByText('Bleibt')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Rückgängig' }));
    expect(await screen.findByText('Flammpfote')).toBeTruthy();
    expect(server.sent('POST /api/entries/remove')[0]!.body).toEqual({ ids: [1] });
  });

  test('a card that cannot be deleted stays', async () => {
    fakeServer({ 'POST /api/entries/remove': refusal(500, 'internal', 'Löschen nicht möglich.') });
    open([card], { width: PHONE });
    swipe('Löschen');
    expect(await screen.findByText('Löschen nicht möglich.')).toBeTruthy();
    expect(screen.getByText('Flammpfote')).toBeTruthy();
  });
});

describe('by keyboard', () => {
  const activeId = () => Number(screen.getByRole('grid').getAttribute('aria-activedescendant')?.slice(6));

  test('one walks through the cards, chooses, opens and searches', async () => {
    open(few);
    const ids = tableIds();
    press('ArrowDown');
    press('ArrowDown');
    press('ArrowDown');
    press('ArrowUp');
    expect(activeId()).toBe(ids[1]);
    press(' ');
    press('ArrowDown', { shiftKey: true });
    expect(chosenIds()).toEqual([ids[1], ids[2]]);
    press('Escape');
    await waitFor(() => expect(chosenIds()).toEqual([]));
    expect(activeId()).toBe(ids[2]);

    press('/');
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
    // Keys belong to the field now, and only the arrow down leads back to the cards.
    press('Delete');
    expect(tableIds()).toEqual(ids);
    press('ArrowDown');
    expect(document.activeElement).toBe(screen.getByRole('grid'));
    expect(activeId()).toBe(ids[0]);
    press('Enter');
    expect(router.place().path).toBe(`/sammlung/${ids[0]}`);
  });

  const deleting = () =>
    fakeServer({ 'POST /api/entries/remove': ({ body }: Call) => ({ changeId: 7, rows: [], removed: body.ids }) });

  test('deleting goes on with the next card, but never deletes that one because the key is held', async () => {
    const server = deleting();
    open(few);
    const ids = tableIds();
    press('ArrowDown');
    press('Delete');
    press('Delete', { repeat: true });
    // Somebody who corrects a search text does not mean the cards.
    press('Backspace');
    expect(tableIds()).toEqual(ids.slice(1));
    expect(activeId()).toBe(ids[1]);
    expect(await screen.findByRole('button', { name: 'Rückgängig' })).toBeTruthy();
    expect(server.sent('POST /api/entries/remove').map(({ body }) => body)).toEqual([{ ids: [ids[0]] }]);
  });

  test('chosen cards nobody sees are not deleted', async () => {
    const server = deleting();
    open(few);
    press('ArrowDown');
    press(' ');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'gibt es nicht' } });
    await waitFor(() => expect(tableIds()).toEqual([]));
    press('Delete');
    expect(server.sent('POST /api/entries/remove')).toEqual([]);
  });

  test('a deleted card needs no number any more that was just tapped', async () => {
    const user = userEvent.setup();
    const server = deleting();
    open(few, { width: 1440 });
    fireEvent.click(row(tableIds()[0]!));
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    press('Delete');
    expect(await screen.findByRole('button', { name: 'Rückgängig' })).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(server.calls.filter(({ method }) => method === 'PATCH')).toEqual([]);
  });
});

test('a click opens the page of a card, and its details beside the table when there is room', () => {
  open(few);
  const [first] = tableIds();
  fireEvent.click(row(first!));
  expect(router.place().path).toBe(`/sammlung/${first}`);
});

test('while cards are being chosen, a click never leads away from them', () => {
  open(few);
  const [first, second] = tableIds();
  fireEvent.click(within(row(first!)).getByRole('checkbox'));
  fireEvent.click(row(second!));
  expect(router.place().path).toBe('/sammlung');
  expect(chosenIds()).toEqual([first, second]);
});

test('with room beside the table a click shows the details there', () => {
  open(few, { width: 1440 });
  const [first] = tableIds();
  fireEvent.click(row(first!));
  expect(router.place().path).toBe('/sammlung');
  const details = screen.getByRole('complementary', { name: 'Einzelheiten' });
  expect(within(details).getByRole('heading').textContent).toBe(few.find(({ id }) => id === first)!.name);
  fireEvent.click(within(details).getByRole('button', { name: 'Ganze Seite' }));
  expect(router.place().path).toBe(`/sammlung/${first}`);
});
