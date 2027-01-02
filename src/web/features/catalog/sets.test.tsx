import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import type { SetInfo } from '#shared/api.ts';
import { sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { router } from '../../app/router.ts';
import { type Call, fakeServer, refusal, sampleBox, samplePrint, setCollection, show } from '../../testing.tsx';
import SetScreen from './SetScreen.tsx';
import SetsScreen from './SetsScreen.tsx';

const SETS = 'GET /api/catalog/sets';
const CARDS = 'GET /api/catalog/set';

const aSet = (changes: Partial<SetInfo>): SetInfo => ({
  ...{ key: 'pokemon/german/testset', name: 'Testset', nameAlt: null, code: 'TST', series: 'Testserie' },
  ...{ released: '2026-03-27', prints: 88, ownedPrints: 0, products: 0, ownedProducts: 0 },
  ...changes,
});
const asked = ({ url }: Call) => Object.fromEntries(new URL(url, 'http://x').searchParams);
/** What was typed and chosen before belongs to the screen of the test before. */
beforeEach(() => act(() => router.replace('/sets')));
const choose = (label: string, option: string) => userEvent.selectOptions(screen.getByLabelText(label), option);

const names = () => screen.getAllByRole('link').map(({ textContent }) => textContent);

test('sets stand under their series and tell how far the collection has got', async () => {
  const user = userEvent.setup();
  fakeServer({
    [SETS]: [
      aSet({ key: 'pokemon/german/c', name: 'Wintersonne', code: 'WIN' }),
      aSet({ key: 'pokemon/german/b', name: 'Nachtlicht', code: 'NAL', ownedPrints: 12 }),
      aSet({
        key: 'pokemon/german/a',
        name: 'テスト',
        nameAlt: 'Frühling',
        code: null,
        series: 'Alte Serie',
        prints: 1,
      }),
    ],
  });
  show(<SetsScreen />);
  const series = (await screen.findByRole('heading', { name: 'Testserie' })).closest('section')!;
  expect(
    within(series)
      .getAllByRole('link')
      .map((link) => link.getAttribute('href')),
  ).toEqual(['/sets/pokemon/german/c', '/sets/pokemon/german/b']);
  expect(within(series).getByText('12 von 88')).toBeTruthy();
  expect(within(series).getByText('88 Karten')).toBeTruthy();
  expect(screen.getByText('1 Karte')).toBeTruthy();

  const field = screen.getByLabelText('Set suchen');
  await user.type(field, 'alte fruhling');
  expect(names()).toEqual([expect.stringContaining('Frühling')]);
  await user.clear(field);
  await user.type(field, 'nal');
  expect(names()).toEqual([expect.stringContaining('Nachtlicht')]);
  await user.clear(field);
  await user.click(screen.getByRole('button', { name: 'Nur angefangene' }));
  expect(names()).toEqual([expect.stringContaining('Nachtlicht')]);
  await user.type(field, 'winter');
  expect(screen.getByText('Kein Set gefunden')).toBeTruthy();
});

test('products count beside the cards of a set and never among them', async () => {
  const user = userEvent.setup();
  fakeServer({
    [SETS]: [
      aSet({ key: 'pokemon/german/c', name: 'Wintersonne', products: 6, ownedProducts: 2 }),
      aSet({ key: 'pokemon/german/b', name: 'Sonderprodukte', series: null, prints: 0, products: 822 }),
      aSet({ key: 'pokemon/german/a', name: 'Nachtlicht', products: 9 }),
      aSet({ key: 'pokemon/german/d', name: 'Demnächst', code: null, prints: 0, products: 18, ownedProducts: 1 }),
    ],
  });
  show(<SetsScreen />);
  const winter = (await screen.findByText('Wintersonne')).closest('li')!;
  expect(winter.textContent).toContain('88 Karten');
  expect(winter.textContent).toContain('2 von 6 Produkten');
  const special = screen.getByText('Sonderprodukte').closest('li')!;
  expect(special.textContent).toContain('822 Produkte');
  expect(special.textContent).not.toContain('Karten');
  expect(screen.getByText('Nachtlicht').closest('li')!.textContent).not.toContain('Produkt');
  // Without cards their place is free, so it is said there and not twice.
  const announced = screen.getByText('Demnächst').closest('li')!;
  expect(announced.textContent).toContain('1 von 18 Produkten');
  expect(announced.textContent).not.toContain('18 Produkte1');
  expect(announced.textContent!.match(/Produkt/g)).toHaveLength(1);
  await user.click(screen.getByRole('button', { name: 'Nur angefangene' }));
  expect(names()).toEqual([expect.stringContaining('Wintersonne'), expect.stringContaining('Demnächst')]);
});

test('a reload finds every set where it was, because it knows the heights of the series above', async () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 0, 210));
  onTestFinished(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  fakeServer({ [SETS]: [aSet({ key: 'pokemon/german/high' })] });
  show(<SetsScreen />);
  await screen.findByText('Testset');
  fireEvent(window, new Event('pagehide'));
  const { series } = JSON.parse(sessionStorage.getItem('kartei-window')!);
  expect(series).toContainEqual([`${innerWidth} pokemon/german/high 1`, 210]);
});

test('game and language stay chosen on the device', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [SETS]: [aSet({})] });
  const { unmount } = show(<SetsScreen />);
  await screen.findByText('Testset');
  await user.selectOptions(screen.getByLabelText('Sprache'), 'Japanisch');
  await user.selectOptions(screen.getByLabelText('Spiel'), 'Cyberpunk');
  await user.selectOptions(screen.getByLabelText('Spiel'), 'Pokémon');
  await waitFor(() =>
    expect(server.sent(SETS).map(asked)).toEqual([
      { game: 'pokemon', lang: 'de' },
      { game: 'pokemon', lang: 'ja' },
      { game: 'cyberpunk', lang: 'en' },
    ]),
  );
  unmount();
  show(<SetsScreen />);
  expect(screen.getByLabelText<HTMLSelectElement>('Sprache').value).toBe('ja');
  await choose('Sprache', 'Deutsch');
});

const card = (number: number, changes: Parameters<typeof samplePrint>[0] = {}) =>
  samplePrint({ key: `pokemon/german/testset/00${number}`, number: `00${number}/100`, ...changes });

test('the progress of a set counts different cards, not pieces', async () => {
  const user = userEvent.setup();
  fakeServer({ [CARDS]: [card(1), card(2), card(3), card(4)] });
  const own = (id: number, number: number, quantity: number, value: number | null) => {
    const { price } = sampleRow();
    return sampleRow({ id, printKey: `pokemon/german/testset/00${number}`, quantity, price: { ...price, value } });
  };
  setCollection([
    own(1, 1, 2, 500),
    own(2, 1, 1, 1000),
    own(3, 3, 1, null),
    sampleRow({
      id: 4,
      printKey: 'pokemon/german/other/001',
      set: { ...sampleRow().set, key: 'pokemon/german/other' },
    }),
  ]);
  show(<SetScreen setKey="pokemon/german/testset" />);
  expect(await screen.findByText('2 von 4')).toBeTruthy();
  expect(screen.getByText('20,00 €')).toBeTruthy();
  expect(screen.getByText('für 3 Karten, 1 ohne Preis')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Testset' })).toBeTruthy();
  expect(screen.getByText('TST, erschienen am 27.03.2026')).toBeTruthy();
  const labels = () => screen.getAllByRole('link').map((link) => link.getAttribute('aria-label'));
  expect(labels()).toEqual([
    'Flammpfote, 001/100, 3 vorhanden',
    'Flammpfote, 002/100, fehlt',
    'Flammpfote, 003/100, 1 vorhanden',
    'Flammpfote, 004/100, fehlt',
  ]);
  await user.click(screen.getByRole('button', { name: 'Fehlende' }));
  expect(labels()).toEqual(['Flammpfote, 002/100, fehlt', 'Flammpfote, 004/100, fehlt']);
  await user.click(screen.getByRole('button', { name: 'Vorhandene' }));
  expect(labels()).toHaveLength(2);
  expect(screen.getAllByRole('link')[0]!.getAttribute('href')).toBe('/karte/pokemon/german/testset/001');
});

test('the products of a set stand below its cards, with a count and price of their own', async () => {
  const user = userEvent.setup();
  const box = sampleBox();
  const [variant] = box.variants;
  const unpriced = { ...variant!, price: { ...variant!.price, value: null } };
  const display = sampleBox({ product: 'display', variants: [unpriced] });
  fakeServer({ [CARDS]: [card(1), card(2), card(3), card(4), display, box] });
  setCollection([
    sampleRow({ id: 1, printKey: 'pokemon/german/testset/001', price: { ...sampleRow().price, value: 450 } }),
    sampleProduct({ id: 2, quantity: 2 }),
  ]);
  show(<SetScreen setKey="pokemon/german/testset" />);
  expect(await screen.findByText('1 von 4')).toBeTruthy();
  expect(screen.getByText('124,50 €')).toBeTruthy();
  expect(screen.getByText('für 1 Karte und 2 Produkte')).toBeTruthy();
  const paper = within(screen.getByRole('heading', { name: '2 Produkte' }).closest('section')!);
  const rows = () => paper.getAllByRole('link');
  expect(rows().map((link) => link.getAttribute('href'))).toEqual([
    '/karte/pokemon/products/display/de',
    '/karte/pokemon/products/etb/de',
  ]);
  expect(rows()[0]!.textContent).toContain('kein Preis');
  expect(rows()[1]!.textContent).toContain('60,00\u00a0€');
  expect(rows()[1]!.textContent).toContain('2 im Besitz');
  // The tabs are about the cards.
  await user.click(screen.getByRole('button', { name: 'Fehlende' }));
  expect(screen.queryByRole('link', { name: 'Flammpfote, 001/100, 1 vorhanden' })).toBeNull();
  expect(rows()).toHaveLength(2);
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
  onTestFinished(() => scroll.mockRestore());
  await user.click(screen.getByRole('button', { name: 'Zu den Produkten' }));
  expect((scroll.mock.contexts[0] as Element).contains(rows()[0]!)).toBe(true);
});

test('a set that has only products promises no cards', async () => {
  fakeServer({ [CARDS]: [sampleBox()] });
  setCollection([]);
  show(<SetScreen setKey="pokemon/german/testset" />);
  expect(await screen.findByRole('heading', { name: '1 Produkt' })).toBeTruthy();
  expect(screen.queryByText(/Karte/)).toBeNull();
  expect(screen.queryByText(/ von /)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Fehlende' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Zu den Produkten' })).toBeNull();
});

test('a set with cards in several languages shows the one chosen in the list, and counts like it', async () => {
  const both = { langs: ['de', 'ja'] };
  fakeServer({ [CARDS]: [card(1, both), card(2, both), card(3, { langs: ['ja'] })], [SETS]: [aSet({})] });
  const own = (id: number, number: number, lang: string) =>
    sampleRow({ id, printKey: `pokemon/german/testset/00${number}`, lang });
  setCollection([own(1, 1, 'de'), own(2, 1, 'ja'), own(3, 3, 'ja')]);
  const { unmount } = show(<SetScreen setKey="pokemon/german/testset" />);
  expect(await screen.findByText('1 von 2')).toBeTruthy();
  expect(screen.getAllByRole('link')).toHaveLength(2);
  await choose('Sprache', 'Japanisch');
  expect(screen.getByText('2 von 3')).toBeTruthy();
  unmount();
  show(<SetsScreen />);
  expect(screen.getByLabelText<HTMLSelectElement>('Sprache').value).toBe('ja');
  await choose('Sprache', 'Deutsch');
});

test('a set in one language names it and offers no other', async () => {
  fakeServer({ [CARDS]: [card(1), card(2)] });
  setCollection([]);
  show(<SetScreen setKey="pokemon/german/testset" />);
  expect(await screen.findByText('Testserie, Deutsch')).toBeTruthy();
  expect(screen.queryByLabelText('Sprache')).toBeNull();
});

test('a set that does not exist leads to all sets, and a failing server can be asked again', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ [CARDS]: refusal(404, 'not-found', 'Dieses Set steht nicht im Katalog.') });
  setCollection([]);
  const { unmount } = show(<SetScreen setKey="pokemon/german/nothing" />);
  expect(await screen.findByText('Dieses Set gibt es nicht')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Alle Sets' })).toBeTruthy();
  unmount();
  server.on(CARDS, refusal(500, 'internal', 'Auf dem Server ist ein Fehler aufgetreten.'));
  show(<SetScreen setKey="pokemon/german/testset" />);
  expect(await screen.findByText('Auf dem Server ist ein Fehler aufgetreten.')).toBeTruthy();
  server.on(CARDS, [card(1)]);
  await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
  expect(await screen.findByText('0 von 1')).toBeTruthy();
});
