import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { SAMPLE_DAY, sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { router, usePlace } from '../../app/router.ts';
import { fakeServer, lookAround, refusal, setCollection, show } from '../../testing.tsx';
import EntryScreen from '../collection/EntryScreen.tsx';
import ManualCardScreen from './ManualCardScreen.tsx';

const ADD = 'POST /api/entries';
/** What was typed before belongs to the screen of the test before. */
beforeEach(() => act(() => router.replace('/suchen/eigene')));
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'In die Sammlung' });

test('a card of ones own reaches the collection with its own price', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [ADD]: { changeId: 5, rows: [sampleRow({ id: 9 })], removed: [] } });
  setCollection([]);
  show(<ManualCardScreen />);
  expect(save().disabled).toBe(true);
  await user.type(screen.getByLabelText('Name'), 'Sonderdruck');
  await user.type(screen.getByLabelText('Set'), 'Messe 2026');
  await user.selectOptions(screen.getByLabelText('Sprache'), 'Japanisch');
  await user.type(screen.getByLabelText('Eigener Preis'), '12,50');
  await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
  expect(screen.getByText('25,00 €')).toBeTruthy();
  await user.click(save());
  await waitFor(() => expect(router.place().path).toBe('/sammlung/9'));
  const { requestId, ...entry } = server.sent(ADD)[0]!.body;
  expect(entry).toEqual({
    manual: {
      ...{ game: 'pokemon', product: null, name: 'Sonderdruck', setName: 'Messe 2026' },
      ...{ number: null, rarity: null },
    },
    lang: 'ja',
    ownPrice: 1250,
    quantity: 2,
    condition: 'NM',
    grader: null,
    grade: null,
    location: null,
    note: null,
    paid: null,
    paidOn: null,
  });
  expect(await screen.findByText('2 × Sonderdruck hinzugefügt')).toBeTruthy();
});

test('a product of ones own has a type instead of a number and a rarity, and is sealed at first', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [ADD]: { changeId: 5, rows: [sampleProduct({ id: 9 })], removed: [] } });
  setCollection([]);
  show(<ManualCardScreen />);
  await user.click(screen.getByRole('radio', { name: 'NM' }));
  await user.click(screen.getByRole('radio', { name: 'Produkt' }));
  expect(screen.queryByLabelText('Nummer')).toBe(null);
  expect(screen.queryByLabelText('Seltenheit')).toBe(null);
  expect(screen.getByRole<HTMLInputElement>('radio', { name: /^Versiegelt(?! mit)/ }).checked).toBe(true);
  // There is no market price for it, so none is promised.
  expect(screen.queryByText(/zum Marktpreis/)).toBe(null);
  await user.selectOptions(screen.getByLabelText('Produktart'), 'Tin');
  await user.type(screen.getByLabelText('Name'), 'Messe-Tin');
  await user.type(screen.getByLabelText('Eigener Preis'), '40');
  await user.click(save());
  await waitFor(() => expect(server.sent(ADD)).toHaveLength(1));
  expect(server.sent(ADD)[0]!.body).toMatchObject({
    manual: { game: 'pokemon', product: 'tin', name: 'Messe-Tin', setName: '', number: null, rarity: null },
    ...{ condition: 'SEALED', ownPrice: 4000, grader: null },
  });
});

test('what was typed about a card is still there when it turns out to be no product, but not sent for one', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [ADD]: { changeId: 5, rows: [sampleProduct({ id: 9 })], removed: [] } });
  setCollection([]);
  show(<ManualCardScreen />);
  await user.type(screen.getByLabelText('Name'), 'Sonderdruck');
  await user.type(screen.getByLabelText('Nummer'), '7');
  await user.click(screen.getByRole('radio', { name: 'Produkt' }));
  await user.click(screen.getByRole('radio', { name: 'Karte' }));
  expect(screen.getByLabelText<HTMLInputElement>('Nummer').value).toBe('7');
  await user.click(screen.getByRole('radio', { name: 'Produkt' }));
  await user.click(save());
  await waitFor(() => expect(server.sent(ADD)).toHaveLength(1));
  expect(server.sent(ADD)[0]!.body.manual).toMatchObject({ product: 'display', number: null });
});

test('the languages follow the game, and what is no price cannot be saved', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [ADD]: refusal(500, 'internal', 'Auf dem Server ist ein Fehler aufgetreten.') });
  setCollection([]);
  show(<ManualCardScreen />);
  await user.type(screen.getByLabelText('Name'), 'Sonderdruck');
  await user.selectOptions(screen.getByLabelText('Sprache'), 'Japanisch');
  await user.selectOptions(screen.getByLabelText('Spiel'), 'Cyberpunk');
  await user.type(screen.getByLabelText('Eigener Preis'), 'viel');
  expect(save().disabled).toBe(true);
  await user.clear(screen.getByLabelText('Eigener Preis'));
  await user.click(save());
  expect(await screen.findByText('Auf dem Server ist ein Fehler aufgetreten.')).toBeTruthy();
  await user.click(save());
  await waitFor(() => expect(server.sent(ADD)).toHaveLength(2));
  const [once, again] = server.sent(ADD).map(({ body }) => body);
  expect(once).toMatchObject({ manual: { game: 'cyberpunk' }, lang: 'en', ownPrice: null });
  expect(again.requestId).toBe(once.requestId);
});

test('the form keeps what was typed, and nobody is called back who has gone on while it was saving', async () => {
  const user = userEvent.setup();
  let finish = (_: unknown) => {};
  const server = fakeServer({ [ADD]: () => new Promise((resolve) => (finish = resolve)) });
  setCollection([]);
  const { unmount } = show(<ManualCardScreen />);
  await user.type(screen.getByLabelText('Name'), 'Sonderdruck');
  await user.type(screen.getByLabelText('Eigener Preis'), '0,50');
  unmount();
  show(<ManualCardScreen />);
  expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Sonderdruck');
  await user.click(save());
  await waitFor(() => expect(server.sent(ADD)).toHaveLength(1));
  expect(server.sent(ADD)[0]!.body.ownPrice).toBe(50);
  act(() => router.push('/sets'));
  finish({ changeId: 5, rows: [sampleRow({ id: 9 })], removed: [] });
  expect(await screen.findByText('1 × Sonderdruck hinzugefügt')).toBeTruthy();
  expect(router.place().path).toBe('/sets');
});

const Screens = () => {
  const { path, key } = usePlace();
  return path === '/suchen/eigene' ? <ManualCardScreen key={key} /> : null;
};

test('the form is there for the next card once its card was saved while one was in another tab', async () => {
  const user = userEvent.setup();
  let finish = (_: unknown) => {};
  fakeServer({ [ADD]: () => new Promise((resolve) => (finish = resolve)) });
  setCollection([]);
  act(() => router.switchTab('/sammlung'));
  show(<Screens />);
  act(() => router.push('/suchen/eigene'));
  await user.type(await screen.findByLabelText('Name'), 'Sonderdruck');
  await user.click(save());
  act(() => router.switchTab('/'));
  await waitFor(() => expect(screen.queryByLabelText('Name')).toBe(null));
  finish({ changeId: 5, rows: [sampleRow({ id: 9 })], removed: [] });
  await screen.findByText('1 × Sonderdruck hinzugefügt');
  act(() => router.switchTab('/sammlung'));
  expect((await screen.findByLabelText<HTMLInputElement>('Name')).value).toBe('');
  expect(save().disabled).toBe(true);
});

test('a card that has arrived and is already shown stays when the form is used for the next one', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [ADD]: () => new Response('Bad gateway', { status: 502 }) });
  setCollection([]);
  act(() => router.switchTab('/sammlung'));
  show(<Screens />);
  act(() => router.push('/suchen/eigene'));
  await user.type(await screen.findByLabelText('Name'), 'Werbekarte');
  await user.click(save());
  await screen.findByText(/nicht bereit/);
  act(() => router.switchTab('/'));
  await waitFor(() => expect(screen.queryByLabelText('Name')).toBe(null));
  act(() => setCollection([sampleRow({ name: 'Werbekarte' })]));
  act(() => router.switchTab('/sammlung'));
  server.on(ADD, { changeId: 6, rows: [sampleRow({ id: 2, name: 'Sonderdruck' })], removed: [] });
  await user.clear(await screen.findByLabelText('Name'));
  await user.type(screen.getByLabelText('Name'), 'Sonderdruck');
  lookAround();
  await user.click(save());
  await screen.findByText('1 × Sonderdruck hinzugefügt');
  const sent = server.calls.filter(({ method }) => method === 'POST').map(({ body }) => body.manual?.name);
  expect(sent).toEqual(['Werbekarte', 'Sonderdruck']);
});

test('a card that got no answer counts once, also when its form is still there much later', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [ADD]: () => new Response('Bad gateway', { status: 502 }) });
  setCollection([]);
  const { unmount } = show(<ManualCardScreen />);
  await user.type(screen.getByLabelText('Name'), 'Werbekarte');
  await user.click(save());
  await screen.findByText(/nicht bereit/);
  // The phone was put away, and iOS has thrown the page out of memory.
  unmount();
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 20 * 60_000);
  onTestFinished(() => now.mockRestore());
  const card = sampleRow({ name: 'Werbekarte' });
  setCollection([card]);
  server.on(ADD, { changeId: 5, rows: [card], removed: [] });
  show(<ManualCardScreen />);
  lookAround();
  await user.click(save());
  await screen.findByText('1 × Werbekarte war schon hinzugefügt');
  const [first, again] = server.sent(ADD).map(({ body }) => body.requestId);
  expect(again).toBe(first);
});

test('a half-filled form can be brought back after going back, but nothing is said about an empty one', async () => {
  const user = userEvent.setup();
  fakeServer();
  setCollection([]);
  act(() => router.tab('/sammlung'));
  show(<Screens />);
  const leave = async () => {
    act(() => router.back('/suchen'));
    await waitFor(() => expect(screen.queryByLabelText('Name')).toBe(null));
  };
  act(() => router.push('/suchen/eigene'));
  await screen.findByLabelText('Name');
  await leave();
  expect(screen.queryByRole('button', { name: 'Zurückholen' })).toBe(null);
  act(() => router.push('/suchen/eigene'));
  await user.type(await screen.findByLabelText('Name'), 'Sonderdruck');
  await user.type(screen.getByLabelText('Eigener Preis'), '0,50');
  // Not taken over yet, as long as the field has the focus.
  await user.clear(screen.getByLabelText('Stückzahl'));
  await user.type(screen.getByLabelText('Stückzahl'), '12');
  await leave();
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  const isThere = async () => {
    expect((await screen.findByLabelText<HTMLInputElement>('Name')).value).toBe('Sonderdruck');
    expect(screen.getByLabelText<HTMLInputElement>('Eigener Preis').value).toBe('0,50');
    expect(screen.getByLabelText<HTMLInputElement>('Stückzahl').value).toBe('12');
  };
  await isThere();
  // And stays there, as in a form that was never left.
  act(() => router.switchTab('/'));
  await waitFor(() => expect(screen.queryByLabelText('Name')).toBe(null));
  act(() => router.switchTab('/sammlung'));
  await isThere();
});

test('a product entered by hand keeps its type when its name is corrected', async () => {
  const user = userEvent.setup();
  const row = sampleProduct({ printKey: 'manual/abc', product: 'tin', name: 'Mese-Tin' });
  const patch = `PATCH /api/entries/${row.id}`;
  const server = fakeServer({
    'POST /api/history': { points: [] },
    [patch]: { changeId: 5, rows: [{ ...row, name: 'Messe-Tin' }], removed: [] },
  });
  setCollection([row]);
  show(<EntryScreen id={String(row.id)} />);
  await user.click(screen.getByRole('button', { name: /Angaben zum Produkt ändern/ }));
  const sheet = within(await screen.findByRole('dialog', { name: 'Angaben zum Produkt' }));
  expect(sheet.getByLabelText<HTMLSelectElement>('Produktart').value).toBe('tin');
  await user.clear(sheet.getByLabelText('Name'));
  await user.type(sheet.getByLabelText('Name'), 'Messe-Tin');
  expect(sheet.queryByText(/Als Zustand gilt/)).toBe(null);
  await user.click(sheet.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Geändert')).toBeTruthy();
  expect(server.sent(patch)[0]!.body.manual).toMatchObject({ product: 'tin', name: 'Messe-Tin' });
});

test('a card typed in before there were products can become one, and the form says what becomes of its state', async () => {
  const user = userEvent.setup();
  const row = sampleRow({ printKey: 'manual/abc', name: 'Messe-Tin', number: '7', condition: 'GD' });
  const patch = `PATCH /api/entries/${row.id}`;
  const server = fakeServer({
    'POST /api/history': { points: [] },
    [patch]: { changeId: 5, rows: [sampleProduct({ id: row.id, printKey: 'manual/abc' })], removed: [] },
  });
  setCollection([row]);
  show(<EntryScreen id={String(row.id)} />);
  await user.click(screen.getByRole('button', { name: /Angaben zur Karte ändern/ }));
  const sheet = within(await screen.findByRole('dialog'));
  expect(sheet.queryByText(/Als Zustand gilt/)).toBe(null);
  await user.click(sheet.getByRole('radio', { name: 'Produkt' }));
  expect(sheet.getByText('Als Zustand gilt danach „Versiegelt“.')).toBeTruthy();
  await user.click(sheet.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Geändert')).toBeTruthy();
  expect(server.sent(patch)[0]!.body.manual).toMatchObject({ product: 'display', number: null });
});

test('what was typed about a card can be corrected', async () => {
  const user = userEvent.setup();
  const set = { ...sampleRow().set, key: 'manual/pokemon/', name: 'Ohne Set', nameAlt: null };
  const row = sampleRow({ printKey: 'manual/abc', name: 'Pikatschu', nameAlt: null, number: '7', rarity: null, set });
  const patch = `PATCH /api/entries/${row.id}`;
  const theirs = { ...row, quantity: 2, updatedAt: '2026-12-30T10:00:00.000Z' };
  const server = fakeServer({
    'POST /api/history': { points: [] },
    'GET /api/collection': { day: SAMPLE_DAY, rows: [theirs] },
    [patch]: refusal(409, 'conflict', 'Der Eintrag wurde inzwischen geändert.'),
  });
  setCollection([row]);
  show(<EntryScreen id={String(row.id)} />);
  await user.click(screen.getByRole('button', { name: /Angaben zur Karte ändern/ }));
  let sheet = within(await screen.findByRole('dialog'));
  expect(sheet.getByLabelText<HTMLInputElement>('Set').value).toBe('');
  await user.clear(sheet.getByLabelText('Name'));
  expect(sheet.getByRole<HTMLButtonElement>('button', { name: 'Speichern' }).disabled).toBe(true);
  await user.type(sheet.getByLabelText('Name'), 'Pikachu');
  await user.type(sheet.getByLabelText('Set'), 'Promos');
  await user.selectOptions(sheet.getByLabelText('Sprache'), 'Japanisch');
  act(() => router.closeSheet());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  sheet = within(await screen.findByRole('dialog'));
  // Another device has changed the entry in the meantime. The form does not pass over that without a word.
  act(() => setCollection([theirs]));
  await user.click(sheet.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Der Eintrag wurde inzwischen geändert.')).toBeTruthy();
  server.on(patch, { changeId: 5, rows: [{ ...theirs, name: 'Pikachu' }], removed: [] });
  lookAround();
  await user.click(sheet.getByRole('button', { name: 'Speichern' }));
  expect(await screen.findByText('Geändert')).toBeTruthy();
  const change = {
    manual: { game: 'pokemon', product: null, name: 'Pikachu', setName: 'Promos', number: '7', rarity: null },
    lang: 'ja',
  };
  expect(server.sent(patch).map(({ body }) => body)).toEqual([
    { ...change, seen: row.updatedAt },
    { ...change, seen: theirs.updatedAt },
  ]);
  expect(screen.getByRole('heading', { level: 1, name: 'Pikachu' })).toBeTruthy();
});
