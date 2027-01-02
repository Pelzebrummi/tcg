import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useLayoutEffect } from 'react';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import type { CollectionRow } from '#shared/card.ts';
import { cardsText } from '#shared/counts.ts';
import { formatMoney } from '#shared/money.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { reportFields } from '#shared/report/fields.ts';
import { runReport } from '#shared/report/run.ts';
import { SAMPLE_GAMES, sampleProduct, sampleRow, sampleRows } from '#shared/report/sample.ts';
import { router, usePlace } from '../../app/router.ts';
import { usePreference } from '../../app/screen.ts';
import { type Call, fakeServer, lookAround, refusal, setCollection, show } from '../../testing.tsx';
import { movePage } from '../../ui/longList.ts';
import { GRADED_NOTE } from '../../ui/Price.tsx';
import type { Arrangement } from './arrange.ts';
import CollectionScreen from './CollectionScreen.tsx';

const { happyDOM } = window as unknown as { happyDOM: { setViewport(size: { width: number; height: number }): void } };

interface Setting {
  width?: number;
  arrangement?: Partial<Arrangement>;
  /** Something else that is on screen at the same time. */
  beside?: ReactNode;
}

/** As in the app: gone while another screen lies above it, and there again after going back. */
const Place = () => usePlace().path === '/sammlung' && <CollectionScreen />;

const pictures = async (count: number) => {
  if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(16 * count);
  else for (let picture = 0; picture < count; picture++) await new Promise(requestAnimationFrame);
};
/** Nothing takes any room here, so everything begins at the top of the page. */
const scrollTo = async (y: number) => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, -scrollY));
  onTestFinished(() => {
    vi.restoreAllMocks();
    window.scrollTo(0, 0);
  });
  // Whoever turns the wheel gets on, even if the list still holds a card.
  fireEvent(window, new WheelEvent('wheel'));
  window.scrollTo(0, y);
  fireEvent.scroll(window);
};

/** The screen as it is when one opens it anew, on the desktop if nothing else is said. */
const open = (rows: CollectionRow[], { width = 1100, arrangement = {}, beside }: Setting = {}) => {
  happyDOM.setViewport({ width, height: 800 });
  onTestFinished(() => happyDOM.setViewport({ width: 1024, height: 768 }));
  act(() => router.replace('/sammlung'));
  const { result } = renderHook(() => usePreference<Partial<Arrangement>>('collection', {}));
  act(() => result.current[1](arrangement));
  setCollection(rows);
  return show(
    <>
      <Place />
      {beside}
    </>,
  );
};
const PHONE = 402;
/** The details find room beside the table. */
const WITH_DETAILS = 1440;

/** Back from the page of a card. */
const goBack = async () => {
  act(() => router.back('/'));
  await waitFor(() => expect(router.place().path).toBe('/sammlung'));
};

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
const box = (id: number) => within(row(id)).getByRole('checkbox');
const activeId = () => Number(screen.getByRole('grid').getAttribute('aria-activedescendant')?.slice(6));
const details = () => screen.queryByRole('complementary', { name: 'Einzelheiten' });
const deleting = () =>
  fakeServer({ 'POST /api/entries/remove': ({ body }: Call) => ({ changeId: 7, rows: [], removed: body.ids }) });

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

  test('of a search are in sight, also when their group was folded during the last one', async () => {
    open(few);
    const lookFor = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
    lookFor(few[0]!.name);
    await waitFor(() => expect(tableIds().length).toBeLessThan(few.length));
    const [id] = tableIds();
    const [divider] = within(screen.getByRole('grid')).getAllByRole('button', { expanded: true });
    fireEvent.click(divider!);
    expect(tableIds()).not.toContain(id);
    lookFor('gibt es nicht');
    await waitFor(() => expect(tableIds()).toEqual([]));
    // Not the cross in the field.
    fireEvent.click(screen.getAllByRole('button', { name: 'Suche leeren' }).at(-1)!);
    lookFor(few[0]!.name);
    await waitFor(() => expect(tableIds()).toContain(id));

    // Another word typed over the last one means another search. A longer one is still the same.
    fireEvent.click(within(screen.getByRole('grid')).getAllByRole('button', { expanded: true })[0]!);
    lookFor(`${few[0]!.name} `);
    expect(tableIds()).not.toContain(id);
    lookFor(few.find((card) => card.id === id)!.set.name);
    await waitFor(() => expect(tableIds()).toContain(id));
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

describe('cards and products in one collection', () => {
  const cards = [sampleRow({ id: 1 }), sampleRow({ id: 2, name: 'Glutschweif', quantity: 2 })];
  const boxes = sampleProduct({ id: 3, quantity: 2 });
  const display = sampleProduct({ id: 4, product: 'display', condition: 'DAMAGED' });
  const all = [...cards, boxes, display];
  const choice = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });
  const lookFor = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
  const button = (name: string) => screen.getAllByText(name).at(-1)!.closest('button')!;

  test('are told apart by a switch, which the line of filters does not repeat', async () => {
    open(all);
    expect(summary()).toBe('3 Karten und 3 Produkte195,00\u00a0€');
    expect(screen.getByRole('grid', { name: 'Karten und Produkte' })).toBeTruthy();
    expect(document.querySelectorAll('[data-product]')).toHaveLength(2);
    fireEvent.click(choice('Produkte'));
    await waitFor(() => expect(tableIds()).toEqual([3, 4]));
    expect(summary()).toBe('3 Produkte180,00\u00a0€');
    expect(screen.queryByText('Nur Produkte')).toBe(null);
    expect(screen.getByRole('button', { name: 'Filter' })).toBeTruthy();
    fireEvent.click(choice('Karten'));
    await waitFor(() => expect(tableIds()).toEqual([2, 1]));
    expect(summary()).toBe('3 Karten15,00\u00a0€');
    fireEvent.click(choice('Alle'));
    await waitFor(() => expect(tableIds()).toHaveLength(4));
  });

  test('have on their own only columns and filters that say something about products', async () => {
    open(all);
    // One is a filter, the other one the head of a column.
    const named = (name: string) => screen.queryAllByRole('button', { name }).length;
    expect([named('Seltenheit'), named('Nummer'), named('Variante'), named('Produktart')]).toEqual([2, 1, 1, 0]);
    fireEvent.click(choice('Produkte'));
    await waitFor(() => expect(tableIds()).toEqual([3, 4]));
    expect([named('Seltenheit'), named('Nummer'), named('Variante'), named('Produktart')]).toEqual([0, 0, 0, 2]);
    fireEvent.click(choice('Karten'));
    await waitFor(() => expect(tableIds()).toEqual([2, 1]));
    expect([named('Seltenheit'), named('Nummer'), named('Variante'), named('Produktart')]).toEqual([2, 1, 1, 0]);
  });

  test('begin with the first product, before that nothing speaks of any', async () => {
    open(cards);
    expect(screen.queryByRole('radio', { name: 'Produkte' })).toBe(null);
    expect(summary()).toBe('3 Karten15,00\u00a0€');
    expect(screen.getByRole('grid', { name: 'Karten' })).toBeTruthy();
    act(() => setCollection(all));
    expect(await screen.findByRole('radio', { name: 'Produkte' })).toBeTruthy();
  });

  test('that are not found are called what was looked for, and the switch stays as it is', async () => {
    open(all);
    lookFor('gibt es nicht');
    expect(await screen.findByText('Nichts gefunden')).toBeTruthy();
    fireEvent.click(choice('Produkte'));
    lookFor('Glutschweif');
    expect(await screen.findByText('Kein Produkt gefunden')).toBeTruthy();
    expect(screen.getByText('Zu „Glutschweif“ gibt es in deiner Sammlung kein Produkt.')).toBeTruthy();
    fireEvent.click(button('Suche leeren'));
    await waitFor(() => expect(tableIds()).toEqual([3, 4]));
    expect(choice('Produkte').checked).toBe(true);
  });

  test('can be only products, and then the way back from the empty half is one tap', async () => {
    open([boxes]);
    expect(summary()).toBe('2 Produkte120,00\u00a0€');
    fireEvent.click(choice('Karten'));
    expect(await screen.findByText('In deiner Sammlung ist noch keine Karte.')).toBeTruthy();
    fireEvent.click(button('Alles zeigen'));
    await waitFor(() => expect(tableIds()).toEqual([3]));
    expect(choice('Alle').checked).toBe(true);
  });

  test('leave no filter behind that nobody sees, when the last product goes', async () => {
    open(all);
    fireEvent.click(choice('Produkte'));
    await waitFor(() => expect(tableIds()).toEqual([3, 4]));
    act(() => setCollection(cards));
    expect(await screen.findByText('Nur Produkte')).toBeTruthy();
    fireEvent.click(button('Filter entfernen'));
    await waitFor(() => expect(tableIds()).toEqual([2, 1]));
  });

  test('stand in the list of the phone with the state they are in', () => {
    open(all, { width: PHONE });
    const list = document.querySelector('section')!;
    const [first, second] = within(list).getAllByRole('listitem');
    expect(first!.textContent).toMatch(/Testset Top-Trainer-Box.*Versiegelt/);
    expect(first!.textContent!.match(/Top-Trainer-Box/g)).toHaveLength(1);
    expect(second!.textContent).toContain('Versiegelt mit Schäden');
    expect(within(first!).getByText('Noch eins')).toBeTruthy();
    expect(within(list).getAllByText('Noch eine')).toHaveLength(2);
    expect(screen.getByRole('button', { expanded: true }).textContent).toContain('6 Stück');
  });

  test('are counted apart when they are chosen and deleted', async () => {
    deleting();
    open(all);
    press('a', { ctrlKey: true });
    expect(bar().textContent).toContain('3 Karten und 3 Produkte');
    fireEvent.click(within(bar()).getByRole('button', { name: 'Löschen' }));
    expect(await screen.findByText('3 Karten und 3 Produkte gelöscht')).toBeTruthy();
  });

  test('are edited together without what only one kind has, and the form says so', async () => {
    fakeServer();
    open(all);
    press('a', { ctrlKey: true });
    fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
    await screen.findByRole('dialog', { name: '3 Karten und 3 Produkte bearbeiten' });
    expect(screen.getByRole('switch', { name: 'Lagerort' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'Zustand' })).toBe(null);
    expect(screen.queryByRole('switch', { name: 'Grading' })).toBe(null);
    expect(screen.getByText(/nur Karten oder nur Produkte/)).toBeTruthy();
  });

  test('of which only products are chosen get one of their own conditions', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ 'PATCH /api/entries': { changeId: 5, rows: [boxes, display], removed: [] } });
    open([boxes, display]);
    press('a', { ctrlKey: true });
    fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
    await screen.findByRole('dialog', { name: '3 Produkte bearbeiten' });
    expect(screen.queryByRole('switch', { name: 'Grading' })).toBe(null);
    expect(screen.queryByText(/nur Karten oder nur Produkte/)).toBe(null);
    await user.click(screen.getByRole('switch', { name: 'Zustand' }));
    // They differ, so the form begins with the usual one.
    expect(screen.getByLabelText<HTMLSelectElement>('Neuer Zustand').value).toBe('SEALED');
    expect(screen.queryByText(/eigenen Preis/)).toBe(null);
    await user.selectOptions(screen.getByLabelText('Neuer Zustand'), 'Geöffnet');
    expect(screen.getByText(/nur mit einem eigenen Preis/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByText('3 Produkte geändert')).toBeTruthy();
    expect(server.sent('PATCH /api/entries')[0]!.body.patch).toEqual({ condition: 'OPENED' });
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
    fireEvent.click(box(ids[1]!));
    expect(chosenIds()).toEqual([ids[1]]);
    fireEvent.click(box(ids[5]!), { shiftKey: true });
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

  test('are a range up to the last click, also when that comes nearer again', () => {
    open(few);
    const ids = tableIds();
    fireEvent.click(box(ids[2]!));
    fireEvent.click(box(ids[4]!));
    fireEvent.click(row(ids[8]!), { shiftKey: true });
    expect(chosenIds()).toEqual([ids[2], ...ids.slice(4, 9)]);
    fireEvent.click(row(ids[5]!), { shiftKey: true });
    expect(chosenIds()).toEqual([ids[2], ids[4], ids[5]]);
    // What was chosen before stays so when a range has come and gone over it.
    fireEvent.click(row(ids[1]!), { shiftKey: true });
    fireEvent.click(row(ids[3]!), { shiftKey: true });
    expect(chosenIds()).toEqual([ids[2], ids[3], ids[4]]);
  });

  test('stay chosen when nobody sees them any more, wherever the next range goes', () => {
    open(few, { arrangement: { groupBy: 'game' } });
    const ids = tableIds();
    fireEvent.click(box(ids[0]!));
    fireEvent.click(box(ids[2]!), { shiftKey: true });
    const [divider] = within(screen.getByRole('grid')).getAllByRole('button', { expanded: true });
    fireEvent.click(divider!);
    const rest = tableIds();
    expect(rest).not.toContain(ids[2]);
    fireEvent.click(box(rest[1]!), { shiftKey: true });
    fireEvent.click(box(rest[3]!), { shiftKey: true });
    expect(chosenIds()).toEqual(rest.slice(1, 4));
    fireEvent.click(divider!);
    expect(chosenIds()).toEqual([...ids.slice(0, 3), ...rest.slice(1, 4)]);
  });

  test('stay chosen when the next range is one in another order', () => {
    open(few);
    const ids = tableIds();
    fireEvent.click(box(ids[2]!));
    fireEvent.click(box(ids[9]!), { shiftKey: true });
    const before = chosenIds();
    fireEvent.click(within(screen.getByRole('columnheader', { name: /^Name/ })).getByRole('button'));
    const other = tableIds();
    const next = other[other.indexOf(ids[2]!) + 1]!;
    fireEvent.click(box(next), { shiftKey: true });
    expect(new Set(chosenIds())).toEqual(new Set([...before, next]));
  });

  test('of several searches come together', async () => {
    open(few);
    const ids = tableIds();
    fireEvent.click(box(ids[0]!));
    const other = few.find(({ name }) => name !== few.find(({ id }) => id === ids[0])!.name)!;
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: other.name } });
    await waitFor(() => expect(tableIds()).not.toContain(ids[0]));
    const hits = tableIds();
    fireEvent.click(within(bar()).getByRole('button', { name: 'Alle auswählen' }));
    fireEvent.change(search, { target: { value: '' } });
    await waitFor(() => expect(tableIds()).toEqual(ids));
    expect(chosenIds()).toEqual(ids.filter((id) => id === ids[0] || hits.includes(id)));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Alle auswählen' }));
    fireEvent.click(within(bar()).getByRole('button', { name: 'Keine auswählen' }));
    expect(chosenIds()).toEqual([]);
  });

  test('are a range among the pictures as well', () => {
    open(few, { width: WITH_DETAILS, arrangement: { view: 'pictures' } });
    const pictures = screen.getAllByRole('link');
    fireEvent.click(pictures[2]!);
    fireEvent.click(pictures[8]!, { shiftKey: true });
    const boxes = screen.getAllByRole<HTMLInputElement>('checkbox');
    const chosen = () => boxes.flatMap(({ checked }, at) => (checked ? at : []));
    expect(chosen()).toEqual([2, 3, 4, 5, 6, 7, 8]);
    fireEvent.click(boxes[4]!, { shiftKey: true });
    expect(chosen()).toEqual([2, 3, 4]);
    fireEvent.click(boxes[6]!);
    expect(chosen()).toEqual([2, 3, 4, 6]);
  });

  test('are ticked by a click anywhere in the cell of their check box, and two quick ones never lead away', async () => {
    const user = userEvent.setup();
    open(few);
    const [first, second] = tableIds();
    fireEvent.click(box(first!).closest('td')!);
    expect(chosenIds()).toEqual([first]);
    fireEvent.click(box(second!).closest('td')!, { shiftKey: true });
    expect(chosenIds()).toEqual([first, second]);
    await user.dblClick(box(second!));
    await user.dblClick(box(second!).closest('td')!);
    expect(chosenIds()).toEqual([first, second]);
    expect(router.place().path).toBe('/sammlung');
  });

  test('are still chosen after a look at the page of a card, except those that were deleted meanwhile', async () => {
    const user = userEvent.setup();
    open(few);
    const [first, second, third, other] = tableIds();
    for (const id of [first, second, third]) fireEvent.click(box(id!));
    await user.dblClick(row(other!));
    expect(router.place().path).toBe(`/sammlung/${other}`);
    setCollection(few.filter(({ id }) => id !== second));
    await goBack();
    await waitFor(() => expect(chosenIds()).toEqual([first, third]));
    expect(bar()).toBeTruthy();
    // It is a step of its own again.
    await goBack();
    await waitFor(() => expect(chosenIds()).toEqual([]));

    act(() => router.push(`/sammlung/${other}`));
    await goBack();
    expect(row(first!)).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve));
    expect(chosenIds()).toEqual([]);
  });

  test('are chosen again when they cannot be deleted, and trying again means the same ones', async () => {
    const server = fakeServer({ 'POST /api/entries/remove': refusal(500, 'internal', 'Löschen nicht möglich.') });
    open(few, { width: WITH_DETAILS });
    const [first, second, third] = tableIds();
    fireEvent.click(row(first!));
    fireEvent.click(box(second!));
    fireEvent.click(box(third!));
    press('Delete');
    expect(tableIds()).not.toContain(second);
    expect(await screen.findByText('Löschen nicht möglich.')).toBeTruthy();
    await waitFor(() => expect(chosenIds()).toEqual([second, third]));
    // Nobody wanted to delete the card beside the table.
    expect(activeId()).toBe(first);
    press('Delete');
    await waitFor(() => expect(server.sent('POST /api/entries/remove')).toHaveLength(2));
    const [once, again] = server.sent('POST /api/entries/remove');
    expect(again!.body).toEqual(once!.body);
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

test('a form that was closed too early can still be brought back while one chooses other cards', async () => {
  fakeServer();
  open(few);
  fireEvent.click(box(tableIds()[1]!));
  fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
  fireEvent.click(await screen.findByRole('switch', { name: 'Lagerort' }));
  fireEvent.change(screen.getByLabelText('Neuer Lagerort'), { target: { value: 'Ordner 9' } });
  act(() => router.closeSheet(2));
  await screen.findByRole('button', { name: 'Zurückholen' });
  fireEvent.click(box(tableIds()[0]!));
  expect(bar()).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Zurückholen' }));
  expect((await screen.findByLabelText<HTMLInputElement>('Neuer Lagerort')).value).toBe('Ordner 9');
});

test('a form for several cards that comes back still knows what it has sent, so that all can be taken back', async () => {
  const CHANGE = 'PATCH /api/entries';
  const server = fakeServer({ [CHANGE]: new Response('Bad gateway', { status: 502 }) });
  open(few);
  press('a', { ctrlKey: true });
  fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
  fireEvent.click(await screen.findByRole('switch', { name: 'Lagerort' }));
  fireEvent.change(screen.getByLabelText('Neuer Lagerort'), { target: { value: 'Kiste 7' } });
  const save = () => within(screen.getByRole('dialog')).getByRole('button', { name: 'Speichern' });
  fireEvent.click(save());
  await screen.findByText(/nicht bereit/);
  act(() => router.closeSheet());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  // It had arrived, and the collection shows it.
  const moved = few.map((card) => ({ ...card, location: 'Kiste 7', updatedAt: '2' }));
  act(() => setCollection(moved));
  server.on(CHANGE, { changeId: 5, rows: moved, removed: [] });
  fireEvent.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  await screen.findByLabelText('Neuer Lagerort');
  act(() => lookAround());
  fireEvent.click(save());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  const [first, again] = server.sent(CHANGE);
  // For another id, the server would put them where they are, and there would be nothing to take back.
  expect(again!.id).toBe(first!.id);
});

test('several cards can be put back where an attempt without an answer had put them long ago', async () => {
  const CHANGE = 'PATCH /api/entries';
  const server = fakeServer({ [CHANGE]: new Response('Bad gateway', { status: 502 }) });
  const moved = (location: string, updatedAt: string) => few.map((card) => ({ ...card, location, updatedAt }));
  open(few);
  const move = async (location: string) => {
    act(() => lookAround());
    press('a', { ctrlKey: true });
    fireEvent.click(within(bar()).getByRole('button', { name: 'Bearbeiten' }));
    fireEvent.click(await screen.findByRole('switch', { name: 'Lagerort' }));
    fireEvent.change(screen.getByLabelText('Neuer Lagerort'), { target: { value: location } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Speichern' }));
  };
  await move('Kiste 7');
  await screen.findByText(/nicht bereit/);
  // A second try is the same change for the server.
  act(() => lookAround());
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Speichern' }));
  await waitFor(() => expect(server.sent(CHANGE)).toHaveLength(2));
  const [first, second] = server.sent(CHANGE);
  expect(second!.id).toBe(first!.id);
  await waitFor(() => expect(screen.getByRole('dialog').querySelector('[inert]')).toBe(null));
  act(() => router.closeSheet());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  // It had arrived, and the collection shows it.
  act(() => setCollection(moved('Kiste 7', '2')));
  server.on('POST /api/changes/5/undo', { changeId: 6, rows: few, removed: [] });
  for (const [location, updatedAt] of [
    ['Ordner 1', '3'],
    ['Kiste 7', '4'],
  ] as const) {
    server.on(CHANGE, { changeId: 5, rows: moved(location, updatedAt), removed: [] });
    await move(location);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  }
  const sent = server.sent(CHANGE).slice(1);
  expect(sent.map(({ body }) => body.patch.location)).toEqual(['Kiste 7', 'Ordner 1', 'Kiste 7']);
  expect(new Set(sent.map(({ id }) => id)).size).toBe(3);
  expect(server.sent('POST /api/changes/5/undo')).toHaveLength(0);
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
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
  onTestFinished(() => {
    touch.mockRestore();
    scroll.mockRestore();
  });
  const note = screen.getByRole('switch', { name: 'Notiz' });
  await user.click(note);
  expect(document.activeElement).toBe(note);
  // It may lie behind the button, and an empty field deletes what was there. So one has to see it.
  expect(scroll).toHaveBeenCalledTimes(1);
  const shown = scroll.mock.contexts[0] as Element;
  expect(shown.contains(screen.getByLabelText('Neue Notiz'))).toBe(true);
  expect(shown.textContent).toBe('Neue Notiz');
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

  test.each([
    ['was saved', () => ({ changeId: 6, rows: [{ ...card, quantity: 3 }], removed: [] })],
    ['could not be saved', () => refusal(404, 'not-found', 'Der Eintrag ist nicht mehr in deiner Sammlung.')],
  ])('nobody hears about the one more piece of a card that is deleted by then, whether it %s', async (_, answer) => {
    let arrive = () => {};
    fakeServer({
      'PATCH /api/entries/1': () => new Promise((resolve) => (arrive = () => resolve(answer()))),
      'POST /api/entries/remove': { changeId: 7, rows: [], removed: [1] },
      'GET /api/collection': { day: '2026-12-30', rows: [] },
    });
    open([card], { width: PHONE });
    swipe('Noch eine');
    await screen.findByText('3 × 5,00 €');
    swipe('Löschen');
    await act(async () => arrive());
    expect(await screen.findByText('Flammpfote gelöscht')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
    // Nothing else has waited below it.
    expect(screen.queryByText(/Jetzt 3 ×|nicht mehr in deiner Sammlung/)).toBe(null);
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

  test('one begins with the first card in sight after scrolling, and does not delete the one that has left it', async () => {
    const server = deleting();
    open(few);
    const ids = tableIds();
    press('ArrowDown');
    await scrollTo(600);
    press('Delete');
    expect(server.calls).toEqual([]);
    press('ArrowDown', { shiftKey: true });
    const at = ids.indexOf(activeId());
    expect(at).toBeGreaterThan(5);
    // The way there is not chosen.
    expect(chosenIds()).toEqual([ids[at]]);
    press('ArrowDown');
    expect(activeId()).toBe(ids[at + 1]);
  });

  test('a card is deleted wherever its row is while one sees its details', async () => {
    const server = deleting();
    open(few, { width: WITH_DETAILS });
    const [first] = tableIds();
    press('ArrowDown');
    await scrollTo(600);
    press('Delete');
    await waitFor(() => expect(server.sent('POST /api/entries/remove')[0]!.body).toEqual({ ids: [first] }));
  });

  test('a card is not deleted while a filter or something else outside of the cards has the focus', async () => {
    const server = deleting();
    open(few, { width: WITH_DETAILS });
    press('ArrowDown');
    const filter = within(screen.getByRole('group', { name: 'Filter' }));
    const outside = [
      filter.getByRole('button', { name: 'Sprache' }),
      screen.getByRole('button', { name: /ohne Preis$/ }),
      screen.getByRole('button', { name: 'Sets' }),
    ];
    for (const button of outside) {
      button.focus();
      press('Delete');
    }
    expect(server.sent('POST /api/entries/remove')).toEqual([]);
    within(details()!).getByRole('button', { name: 'Ganze Seite' }).focus();
    press('Delete');
    await waitFor(() => expect(server.sent('POST /api/entries/remove')).toHaveLength(1));
  });

  test('a card that cannot be deleted is the active one again, so that trying again means the same card', async () => {
    const server = fakeServer({ 'POST /api/entries/remove': refusal(500, 'internal', 'Löschen nicht möglich.') });
    open(few);
    const [first, second] = tableIds();
    press('ArrowDown');
    press('Delete');
    expect(activeId()).toBe(second);
    await waitFor(() => expect(activeId()).toBe(first));
    press('Delete');
    await waitFor(() => expect(server.sent('POST /api/entries/remove')).toHaveLength(2));
    expect(server.sent('POST /api/entries/remove')[1]!.body).toEqual({ ids: [first] });
  });

  test('whoever has gone on to another card meanwhile stays there when one cannot be deleted', async () => {
    let refuse = () => {};
    fakeServer({
      'POST /api/entries/remove': () =>
        new Promise((done) => {
          refuse = () => done(refusal(500, 'internal', 'Löschen nicht möglich.'));
        }),
    });
    open(few);
    const [first, , third] = tableIds();
    press('ArrowDown');
    press('Delete');
    press('ArrowDown');
    refuse();
    await waitFor(() => expect(tableIds()).toContain(first));
    expect(activeId()).toBe(third);
  });

  test('one goes on with a card after coming back from its page', async () => {
    open(few, { width: WITH_DETAILS });
    const [, second] = tableIds();
    press('ArrowDown');
    press('ArrowDown');
    press('Enter');
    for (const _ of ['back', 'once more']) {
      expect(router.place().path).toBe(`/sammlung/${second}`);
      await goBack();
      // Going back puts the focus on the link one has followed.
      await waitFor(() => expect(document.activeElement).toBe(within(row(second!)).getByRole('link')));
      press('Enter');
    }
    await goBack();
    press(' ');
    expect(chosenIds()).toEqual([second]);
  });

  test('the shift key chooses all cards one goes over, and fewer again on the way back', () => {
    open(few);
    const ids = tableIds();
    press('ArrowDown');
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']) press(key, { shiftKey: true });
    expect(chosenIds()).toEqual(ids.slice(0, 3));
  });

  test('a deleted card needs no number any more that was just tapped', async () => {
    const user = userEvent.setup();
    const server = deleting();
    open(few, { width: WITH_DETAILS });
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

test('a double click opens the page of a card, also when the details have come below the pointer in between', () => {
  open(few, { width: WITH_DETAILS });
  const [first] = tableIds();
  fireEvent.mouseDown(row(first!), { detail: 1 });
  fireEvent.click(row(first!), { detail: 1 });
  fireEvent.mouseDown(within(details()!).getByRole('button', { name: 'Eins mehr' }), { detail: 2 });
  expect(router.place().path).toBe(`/sammlung/${first}`);
});

test('a double click on a button of the details is two clicks on that button', async () => {
  const user = userEvent.setup();
  fakeServer();
  open([sampleRow({ quantity: 2 })], { width: WITH_DETAILS });
  fireEvent.click(row(1));
  await user.dblClick(within(details()!).getByRole('button', { name: 'Eins mehr' }));
  expect(within(details()!).getByRole<HTMLInputElement>('textbox', { name: 'Stückzahl' }).value).toBe('4');
  expect(router.place().path).toBe('/sammlung');
});

test('a text in the table can be marked without opening its card', () => {
  open(few);
  const [first] = tableIds();
  const number = row(first!).querySelector('td:last-child')!;
  getSelection()!.selectAllChildren(number);
  fireEvent.click(number);
  expect(router.place().path).toBe('/sammlung');
  getSelection()!.removeAllRanges();
  fireEvent.click(number);
  expect(router.place().path).toBe(`/sammlung/${first}`);
});

test('a click with the shift key marks no text, and the keys belong to the cards again', () => {
  open(few);
  const [first, second] = tableIds();
  screen.getByRole('searchbox').focus();
  expect(fireEvent.mouseDown(row(second!), { shiftKey: true })).toBe(false);
  // On the table it would look as if one had used the keys to get there.
  expect(document.activeElement).toBe(document.body);
  press('ArrowDown');
  expect(activeId()).toBe(first);
});

test('every row has its number, because only a part of a long table exists', () => {
  open(few);
  const table = screen.getByRole('grid');
  const numbers = within(table)
    .getAllByRole('row')
    .flatMap((line) => line.getAttribute('aria-rowindex') ?? []);
  expect(numbers).toEqual(
    Array.from({ length: Number(table.getAttribute('aria-rowcount')) - 1 }, (_, at) => `${at + 2}`),
  );
});

test('rows and dividers are higher with larger letters, so that no figure lies on another one', () => {
  const heightWith = (letters: string) => {
    document.documentElement.style.fontSize = letters;
    const { unmount } = open(few);
    const height = Number.parseFloat(screen.getByRole('grid').querySelector('tbody')!.style.height);
    unmount();
    return height;
  };
  onTestFinished(() => {
    document.documentElement.style.fontSize = '';
  });
  expect(heightWith('30px')).toBe(2 * heightWith('15px'));
});

test('a table that was scrolled sideways is like that again after coming back', async () => {
  open(few);
  const parts = () => [...screen.getByRole('grid').querySelectorAll('[data-sideways]')];
  parts().at(-1)!.scrollLeft = 300;
  fireEvent.scroll(parts().at(-1)!);
  act(() => router.push('/sammlung/1'));
  await goBack();
  expect(parts().map(({ scrollLeft }) => scrollLeft)).toEqual(parts().map(() => 300));
});

test('another order begins at its first card, but nobody loses the place because of a column in another window', () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -1000));
  onTestFinished(() => void vi.restoreAllMocks());
  const arrangement: Partial<Arrangement> = { sort: { field: 'name', dir: 'asc' }, columns: ['set', 'price'] };
  open(few, { arrangement });
  window.scrollTo(0, 1000);
  expect(screen.queryByRole('columnheader', { name: /Zustand/ })).toBeNull();
  localStorage.setItem('kartei-collection', JSON.stringify({ ...arrangement, columns: ['set', 'price', 'condition'] }));
  act(() => void dispatchEvent(new StorageEvent('storage', { key: 'kartei-collection' })));
  screen.getByRole('columnheader', { name: /Zustand/ });
  expect(scrollY).toBe(1000);
  fireEvent.click(within(screen.getByRole('grid')).getByRole('button', { name: 'Preis' }));
  expect(scrollY).toBe(0);
});

test('over a reload only those heights of lines are kept that this window needs', () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 0, 100));
  onTestFinished(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  const keptIn = (width: number) => {
    const { unmount } = open(few, { width });
    fireEvent(window, new Event('pagehide'));
    unmount();
    const { cards } = JSON.parse(sessionStorage.getItem('kartei-window')!) as { cards: [string, number][] };
    return [...new Set(cards.map(([key, height]) => `${key.split(' ')[0]}: ${height}`))];
  };
  expect(keptIn(380)).toEqual(['380: 100']);
  expect(keptIn(385)).toEqual(['385: 100']);
});

/** The browser tells of a movement as soon as another list has appeared, before the old one has stopped listening. */
const Movement = () => {
  const [{ view }] = usePreference<Partial<Arrangement>>('collection', {});
  // biome-ignore lint/correctness/useExhaustiveDependencies: whenever another list appears
  useLayoutEffect(() => void fireEvent.scroll(window), [view]);
  return null;
};
test('a list that has just given way to another one no longer looks where the page is', () => {
  const failed = vi.fn();
  const over = new AbortController();
  addEventListener('error', failed, { signal: over.signal });
  onTestFinished(() => over.abort());
  open(few, { beside: <Movement /> });
  localStorage.setItem('kartei-collection', JSON.stringify({ view: 'pictures' }));
  act(() => void dispatchEvent(new StorageEvent('storage', { key: 'kartei-collection' })));
  expect(screen.queryByRole('grid')).toBeNull();
  expect(failed).not.toHaveBeenCalled();
});

describe('right after cards have arrived, while the list still holds those one is looking at', () => {
  let clock = 0;
  const cards = sampleRows(60, 3);
  const [newest] = idsOf(report(cards, { groupBy: [] }));
  const others = cards.filter(({ id }) => id !== newest);
  /** Someone looks at cards further down, and another one is about to come. */
  const lookOn = async (setting: Setting = {}) => {
    vi.useFakeTimers();
    // What somebody has done in the test before is long over.
    clock += 10_000;
    vi.advanceTimersByTime(clock);
    onTestFinished(() => void vi.useRealTimers());
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(5000);
    open(others, { arrangement: { groupBy: null }, ...setting });
    await scrollTo(900);
    // While one scrolls, no card is held.
    await act(() => pictures(20));
  };
  const arrive = async (setting?: Setting) => {
    await lookOn(setting);
    act(() => setCollection(cards));
    await act(() => pictures(1));
    // The page has followed the cards, and nobody has told the list of it.
    expect(scrollY).toBeGreaterThan(900);
  };

  test('another order begins at its first card', async () => {
    await arrive();
    fireEvent.click(within(screen.getByRole('grid')).getByRole('button', { name: 'Preis' }));
    await act(() => pictures(2));
    expect(scrollY).toBe(0);
  });

  test('they stay until the list knows where the page is, however late the browser tells it', async () => {
    await arrive();
    const y = scrollY;
    await act(() => pictures(6));
    window.scrollTo(0, 300);
    await act(() => pictures(2));
    expect(scrollY).toBe(y);
  });

  /** The list remembers the heights, also for the next test. */
  const turnOut = (height: number) =>
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      return new DOMRect(0, -scrollY, 0, this.matches('li') ? height : 0);
    });
  test('lines above them that turn out higher meanwhile move the page as well', async () => {
    await arrive({ width: PHONE });
    const y = scrollY;
    turnOut(200);
    await act(() => pictures(1));
    expect(scrollY).toBeGreaterThan(y);
  });

  test('but not under a finger', async () => {
    await arrive({ width: PHONE });
    const height = () => document.querySelector('section')!.parentElement!.style.height;
    const before = height();
    turnOut(300);
    fireEvent(window, new Event('touchmove'));
    await act(() => pictures(8));
    expect(height()).toBe(before);
  });

  test('in a window of another size they stay as well, even if the browser moves the page before it tells', async () => {
    await lookOn();
    // The last bit of a movement draws no other lines.
    for (const y of [930, 935]) {
      window.scrollTo(0, y);
      fireEvent.scroll(window);
    }
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1000);
    // Near its end the page has become too short.
    window.scrollTo(0, 860);
    fireEvent.scroll(window);
    fireEvent(window, new Event('resize'));
    await act(() => pictures(2));
    expect(scrollY).toBe(935);
  });

  test('as long as the page is too short for them the list does not let go of them', async () => {
    await arrive();
    const y = scrollY;
    const { scrollTo } = window;
    let end = 300;
    vi.spyOn(window, 'scrollTo').mockImplementation(((to: ScrollToOptions) =>
      Reflect.apply(scrollTo, window, [{ ...to, top: Math.min(to.top!, end) }])) as typeof scrollTo);
    movePage(y);
    fireEvent.scroll(window);
    await act(() => pictures(10));
    expect(scrollY).toBe(300);
    end = 5000;
    await act(() => pictures(2));
    expect(scrollY).toBe(y);
  });

  /** The end of the page comes closer when the window gets higher. */
  const getHigher = async () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1200);
    window.scrollTo(0, 700);
    fireEvent.scroll(window);
    fireEvent(window, new Event('resize'));
    await act(() => pictures(1));
  };
  const getNarrower = async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1000);
    fireEvent(window, new Event('resize'));
    await act(() => pictures(2));
  };
  test('a window that is turned may get its new height first', async () => {
    await lookOn();
    await getHigher();
    await getNarrower();
    expect(scrollY).toBe(900);
  });

  test('there the first card in sight stays even if it has only just taken the place of another one', async () => {
    await lookOn();
    const order = idsOf(report(cards, { groupBy: [] })).slice(1);
    const [first, last] = [order[21]!, order.at(-1)!].map((id) => cards.find((card) => card.id === id)!);
    const swapped = new Map([
      [first!.id, { ...last!, id: first!.id }],
      [last!.id, { ...first!, id: last!.id }],
    ]);
    act(() => setCollection(cards.flatMap((card) => (order.includes(card.id) ? [swapped.get(card.id) ?? card] : []))));
    await act(() => pictures(10));
    await getNarrower();
    expect(scrollY).toBe(900);
  });

  test('there one still sees the beginning of an order one has only just asked for', async () => {
    await lookOn();
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(() => new DOMRect(0, 100 - scrollY));
    window.scrollTo(0, 40);
    fireEvent.scroll(window);
    await act(() => pictures(20));
    fireEvent.click(within(screen.getByRole('grid')).getByRole('button', { name: 'Name' }));
    await act(() => pictures(20));
    await getNarrower();
    expect(scrollY).toBe(40);
  });

  test('whoever scrolls on in a higher window stays there when it gets narrower as well', async () => {
    await lookOn();
    await getHigher();
    await act(() => pictures(40));
    window.scrollTo(0, 500);
    fireEvent.scroll(window);
    await getNarrower();
    expect(scrollY).toBe(500);
  });

  test('a short scroll that takes the bars of the browser away counts as well', async () => {
    await lookOn();
    await getHigher();
    window.scrollTo(0, 500);
    fireEvent.scroll(window);
    for (const count of [15, 25]) await act(() => pictures(count));
    await getNarrower();
    expect(scrollY).toBe(500);
  });

  test('below a title bar that covers more there than before', async () => {
    await lookOn();
    const styleOf = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
      const style = styleOf(element);
      return new Proxy(style, {
        get: (_, name) => {
          const value = name === 'scrollMarginTop' ? '60px' : Reflect.get(style, name);
          return value instanceof Function ? value.bind(style) : value;
        },
      });
    });
    await getNarrower();
    expect(scrollY).toBe(840);
  });

  test('whoever has closed a sheet, which takes the scroll bar away for that time, scrolls on at once', async () => {
    await lookOn();
    const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(innerWidth + 15);
    fireEvent(window, new Event('resize'));
    await act(() => pictures(10));
    width.mockRestore();
    fireEvent(window, new WheelEvent('wheel'));
    window.scrollTo(0, 1000);
    fireEvent.scroll(window);
    await act(() => pictures(4));
    expect(scrollY).toBe(1000);
  });

  const lines = () => [...document.querySelectorAll<HTMLElement>('li[data-index]')];
  /** How far below the upper edge a line is when all lines on screen are of this height. */
  const placeOf = (index: string, height: number) => {
    const start = Number.parseFloat(lines()[0]!.parentElement!.style.paddingTop);
    return start + height * lines().findIndex(({ dataset }) => dataset.index === index) - scrollY;
  };
  /** The first line that is not cut off above, and how far below the edge it is. */
  const firstWhole = (height: number): [string, number] => {
    const [first] = lines().flatMap(({ dataset: { index } }) => (placeOf(index!, height) >= 0 ? [index!] : []));
    return [first!, placeOf(first!, height)];
  };
  /** The page only stands at such places. */
  const standAt = (placeOf: (top: number) => number) => {
    const { scrollTo } = window;
    return vi
      .spyOn(window, 'scrollTo')
      .mockImplementation(((to: ScrollToOptions) =>
        Reflect.apply(scrollTo, window, [{ ...to, top: placeOf(to.top!) }])) as typeof scrollTo);
  };

  test('in a page made smaller, which only stands at whole pixels of the screen, it comes to rest', async () => {
    await lookOn();
    const { style } = screen.getByRole('grid').querySelector('tbody')!;
    const height = Number.parseFloat(style.height) / (cards.length - 1);
    // A row is half a pixel higher than so many whole ones on the screen, the farthest from where the page can stand.
    const ratio = (Math.floor(height * 0.75) + 0.5) / height;
    vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(ratio);
    const moved = standAt((top) => Math.round(top * ratio) / ratio);
    window.scrollTo({ top: 900 });
    fireEvent.scroll(window);
    await act(() => pictures(20));
    act(() => setCollection(cards));
    await act(() => pictures(3));
    expect(scrollY).toBeGreaterThan(910);
    moved.mockClear();
    await act(() => pictures(5));
    expect(moved).not.toHaveBeenCalled();
  });

  /** Someone looks at cards on a phone and turns it. The page then ends where it is told. */
  const lookOnPhone = async (width: number) => {
    await lookOn({ width });
    window.scrollTo(0, 830);
    fireEvent.scroll(window);
    await act(() => pictures(15));
    let end = 5000;
    standAt((top) => Math.min(top, end));
    const endAt = (y: number) => {
      end = y;
      window.scrollTo({ top: scrollY });
      fireEvent.scroll(window);
    };
    const turn = async (width: number, height: number, last: number) => {
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(width);
      turnOut(height);
      endAt(last);
      fireEvent(window, new Event('resize'));
      const { scrollY: before } = window;
      await act(() => pictures(1));
      if (scrollY !== before) fireEvent.scroll(window);
      // The list is drawn once more while it still leads to a place the page does not have.
      for (const count of [30, 50]) await act(() => pictures(count));
    };
    return { turn, endAt };
  };
  const USUAL = 82.25;

  // At these widths no line is known to have another height.
  test.each([
    ['', 510, 5000],
    [', also from the end of a page that is too short there', 520, 400],
  ])('whoever turns the phone there and back sees the same as before%s', async (_, upright, there) => {
    const { turn } = await lookOnPhone(upright);
    const [first, before] = firstWhole(USUAL);
    // Lower lines have room above it there.
    expect(before).toBeGreaterThan(50);
    await turn(upright + 200, 50, there);
    await turn(upright, USUAL, 5000);
    expect(placeOf(first, USUAL)).toBeCloseTo(before, 0);
    // But whoever scrolls there gets on.
    await turn(upright + 200, 50, there);
    window.scrollTo({ top: scrollY - 20 });
    fireEvent.scroll(window);
    await act(() => pictures(15));
    const [other, seen] = firstWhole(50);
    await turn(upright, USUAL, 5000);
    expect(placeOf(other, USUAL)).toBeCloseTo(seen, 0);
  });

  test('where the page has been too short for that they stay when it gets longer without a turn', async () => {
    const { turn, endAt } = await lookOnPhone(540);
    await turn(740, 50, 400);
    const { scrollY: y } = window;
    expect(y).toBe(400);
    // Choosing gives the lines other heights, and its bar takes room below them.
    act(() => router.openMode('auswahl'));
    expect(screen.getAllByRole('checkbox').length).toBeGreaterThan(0);
    endAt(5000);
    await act(() => pictures(15));
    expect(scrollY).toBe(y);
  });

  test('whoever reads the end of a list sideways sees it again after a turn upright and back', async () => {
    await lookOn({ width: 700 });
    standAt((top) => Math.min(top, others.length * USUAL - innerHeight));
    const turnTo = async (width: number, height: number) => {
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(width);
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(height);
      window.scrollTo({ top: scrollY });
      fireEvent(window, new Event('resize'));
      await act(() => pictures(70));
    };
    await turnTo(700, 250);
    window.scrollTo({ top: 1e6 });
    fireEvent.scroll(window);
    await act(() => pictures(20));
    const { scrollY: y } = window;
    // There the page ends earlier, so the same cards are further down.
    await turnTo(390, 650);
    expect(scrollY).toBe(y - 400);
    await turnTo(700, 250);
    expect(scrollY).toBe(y);
  });

  test('a window that gets lower shows what one has seen in its upper part', async () => {
    await lookOn({ width: 530 });
    const usual = 82.25;
    window.scrollTo(0, 11 * usual - 70);
    fireEvent.scroll(window);
    await act(() => pictures(20));
    const [next, place] = firstWhole(usual);
    expect(place).toBeCloseTo(70, 0);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(730);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(60);
    turnOut(120);
    fireEvent(window, new Event('resize'));
    await act(() => pictures(2));
    // There is no room for this one. The one above it begins where it did before.
    expect(placeOf(next, 120)).toBeCloseTo(70 - usual + 120, 0);
  });

  test('after a turn on the page of a card one finds the same as after a turn here', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => innerWidth - 32);
    await lookOn({ width: PHONE, arrangement: { view: 'pictures', groupBy: null } });
    const turnTo = (width: number) => {
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(width);
      fireEvent(window, new Event('resize'));
      return act(() => pictures(10));
    };
    const upright = scrollY;
    const height = Number.parseFloat(document.querySelector('section')!.style.height) / Math.ceil(others.length / 3);
    const [index] = firstWhole(height);
    const first = document.querySelector(`[data-index="${index}"] a`)!.getAttribute('href');
    await turnTo(PHONE + 400);
    const sideways = scrollY;
    expect(sideways).toBeLessThan(upright - 100);
    await turnTo(PHONE);
    expect(scrollY).toBe(upright);
    act(() => router.push('/sammlung/1'));
    await turnTo(PHONE + 400);
    act(() => router.back('/'));
    await act(() => pictures(10));
    expect(scrollY).toBe(sideways);

    // Even if the first one has been deleted there.
    await turnTo(PHONE);
    act(() => router.push('/sammlung/1'));
    await turnTo(PHONE + 400);
    act(() => setCollection(others.filter(({ id }) => `/sammlung/${id}` !== first)));
    act(() => router.back('/'));
    await act(() => pictures(10));
    expect(Math.abs(scrollY - sideways)).toBeLessThan(250);
  });

  test('where one only sees dividers it is the first one that stays', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => innerWidth - 32);
    await lookOn({ width: PHONE, arrangement: { view: 'pictures', groupBy: 'rarity' } });
    const goTo = async (y: number) => {
      window.scrollTo(0, y);
      fireEvent.scroll(window);
      await act(() => pictures(20));
    };
    await goTo(0);
    for (;;) {
      const [, next] = screen.queryAllByRole('button', { expanded: true });
      if (!next) break;
      fireEvent.click(next);
    }
    /** How far below the upper edge the dividers are. */
    const dividers = () =>
      [...document.querySelectorAll<HTMLElement>('section')].map(({ style }) => Number.parseFloat(style.top) - scrollY);
    const [, second] = dividers();
    await goTo(second! + 10);
    const before = scrollY;
    expect(dividers()[1]).toBe(-10);
    // The pictures above them need fewer lines there.
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(PHONE + 400);
    fireEvent(window, new Event('resize'));
    await act(() => pictures(2));
    expect(scrollY).toBeLessThan(before - 100);
    expect(dividers()[1]).toBeCloseTo(-10, 0);
  });

  /** Someone looks for a card, but React does not get any further than to the few hits before it may go on. */
  const beginSearch = async () => {
    let isReady = false;
    let goOn = () => {};
    const ready = new Promise<void>((done) => {
      goOn = done;
    });
    const { groupBy } = Map;
    vi.spyOn(Map, 'groupBy').mockImplementation(((lines: unknown[], groupOf: never) => {
      if (!isReady && lines.length < 5) throw ready;
      return groupBy.call(Map, lines, groupOf);
    }) as typeof Map.groupBy);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: cards[0]!.name } });
    await act(() => pictures(3));
    return () => {
      isReady = true;
      return act(async () => goOn());
    };
  };

  test('the arrow keys find the first card in sight even while React is still drawing the hits of a search', async () => {
    await lookOn({ arrangement: { view: 'pictures', groupBy: null } });
    const cardsOf = (line: HTMLElement) => [...line.querySelectorAll('a')].map((card) => card.getAttribute('href'));
    const drawn = lines().map(cardsOf);
    const goOn = await beginSearch();
    expect(lines().map(cardsOf)).toEqual(drawn);
    press('ArrowDown');
    press('Enter');
    expect(drawn.slice(1).map(([first]) => first)).toContain(router.place().path);
    await goOn();
  });

  test('they let go of the page while React is still drawing the hits of a search', async () => {
    await arrive({ width: PHONE });
    const y = scrollY;
    vi.mocked(Element.prototype.getBoundingClientRect).mockClear();
    const goOn = await beginSearch();
    expect(lines().length).toBeGreaterThan(10);
    expect(scrollY).toBe(y);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(PHONE - 10);
    fireEvent(window, new Event('resize'));
    await act(() => pictures(3));
    const measured = vi.mocked(Element.prototype.getBoundingClientRect).mock.contexts;
    expect(measured.filter((element) => (element as Element).matches('li'))).toEqual([]);
    await goOn();
    await act(() => pictures(3));
    expect(lines().length).toBeLessThan(5);
    expect(scrollY).toBe(0);
  });

  test('the others stay even if the very card that is held is deleted', async () => {
    await arrive();
    const height = scrollY - 900;
    const order = idsOf(report(cards, { groupBy: [] })).slice(1);
    const held = order[Math.ceil(900 / height)];
    act(() => setCollection(cards.filter(({ id }) => id !== held)));
    await act(() => pictures(2));
    expect(scrollY).toBe(900);
  });

  test('there they are also found again when the list has already measured lines for it', async () => {
    // At this width no line is known to have another height.
    await lookOn({ width: 500 });
    const usual = 82.25;
    const [first, before] = firstWhole(usual);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(700);
    turnOut(120);
    // Right after it has moved the page, the list measures every line as soon as it is drawn.
    movePage(scrollY);
    window.scrollTo(0, 300);
    fireEvent.scroll(window);
    fireEvent(window, new Event('resize'));
    await act(() => pictures(2));
    expect(placeOf(first, 120)).toBeCloseTo(before, 0);
  });

  test('whoever taps on the open tab gets to the start', async () => {
    await arrive({ beside: <nav>Sammlung</nav> });
    fireEvent.click(screen.getByText('Sammlung', { selector: 'nav' }));
    window.scrollTo(0, 0);
    await act(() => pictures(8));
    expect(scrollY).toBe(0);
  });

  const presses: [string, Event][] = [
    ['a key', new KeyboardEvent('keydown', { key: 'PageUp' })],
    ['the scroll bar', new MouseEvent('mousedown', { clientX: 1100 })],
    ['the wheel as a button', new MouseEvent('mousedown', { button: 1 })],
  ];
  test.each([['the wheel', new WheelEvent('wheel')], ['a finger', new Event('touchmove')], ...presses])(
    'whoever scrolls with %s gets on',
    async (_, event) => {
      await arrive();
      fireEvent(window, event);
      window.scrollTo(0, 300);
      await act(() => pictures(8));
      expect(scrollY).toBe(300);
    },
  );

  /** Someone goes on to a card further down, and the page moves. */
  const goOn = async () => {
    await lookOn();
    for (let at = 1; at <= 6; at++) press('ArrowDown');
    await act(() => pictures(5));
    window.scrollTo(0, 940);
    fireEvent.scroll(window);
  };

  test('the arrow keys move the page, and yet the active card is held', async () => {
    await goOn();
    act(() => setCollection(cards));
    await act(() => pictures(2));
    expect(scrollY).toBeGreaterThan(940);
  });

  test('but not for someone who scrolls away from it', async () => {
    await goOn();
    fireEvent(window, new WheelEvent('wheel'));
    act(() => setCollection(cards));
    await act(() => pictures(2));
    expect(scrollY).toBe(940);
  });

  test.each(presses)(
    'nor is anyone held who has used %s just before, while the page is about to move',
    async (_, event) => {
      await lookOn();
      fireEvent(window, event);
      await act(() => pictures(10));
      act(() => setCollection(cards));
      window.scrollTo(0, 300);
      await act(() => pictures(8));
      expect(scrollY).toBe(300);
    },
  );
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
  fakeServer();
  open(few, { width: WITH_DETAILS });
  const [first] = tableIds();
  fireEvent.click(row(first!));
  expect(router.place().path).toBe('/sammlung');
  expect(within(details()!).getByRole('heading').textContent).toBe(few.find(({ id }) => id === first)!.name);
  fireEvent.click(within(details()!).getByRole('button', { name: 'Ganze Seite' }));
  expect(router.place().path).toBe(`/sammlung/${first}`);
});
