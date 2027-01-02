import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';
import { sampleRow } from '#shared/report/sample.ts';
import { cardPath, router } from '../../app/router.ts';
import { fakeServer, sampleBox, samplePrint, setCollection, show } from '../../testing.tsx';
import ManualCardScreen from './ManualCardScreen.tsx';
import SearchScreen from './SearchScreen.tsx';

const first = samplePrint();
const second = samplePrint({ key: 'pokemon/german/testset/002', name: 'Glutschweif', number: '002/100' });
const SEARCH = 'GET /api/catalog/search';
const PRINT = 'GET /api/catalog/print';
const field = () => screen.getByPlaceholderText<HTMLInputElement>('Name, Set oder Nummer');

beforeEach(() => {
  router.replace('/suchen');
  setCollection([]);
});

test('the plus adds a card without leaving the search, and the next name replaces the old one', async () => {
  const user = userEvent.setup();
  const server = fakeServer({
    [SEARCH]: { prints: [first, second], next: null },
    [PRINT]: second,
    'POST /api/entries': { changeId: 5, rows: [sampleRow({ id: 9, printKey: second.key })], removed: [] },
  });
  show(<SearchScreen />);
  await user.type(field(), 'glut');
  await user.click(await screen.findByRole('button', { name: 'Glutschweif hinzufügen' }));
  await user.click(await screen.findByRole('button', { name: 'In die Sammlung' }));
  expect(await screen.findByText('1 × Glutschweif hinzugefügt')).toBeTruthy();
  expect(server.sent('POST /api/entries')[0]!.body).toMatchObject({ printKey: second.key, quantity: 1 });
  expect(router.place().path).toBe('/suchen');
  await waitFor(() => expect(document.activeElement).toBe(field()));
  await user.keyboard('flamm');
  expect(field().value).toBe('flamm');
});

test('the form does not wait for the server, because the results already know the card', async () => {
  const user = userEvent.setup();
  fakeServer({ [SEARCH]: { prints: [first], next: null }, [PRINT]: () => new Promise(() => {}) });
  show(<SearchScreen />);
  await user.type(field(), 'flamm');
  await user.click(await screen.findByRole('button', { name: 'Flammpfote hinzufügen' }));
  const sheet = within(await screen.findByRole('dialog'));
  await user.click(sheet.getByRole('radio', { name: /Reverse Holo/ }));
  expect(sheet.getByText('12,00 €', { selector: 'strong' })).toBeTruthy();
});

test('arrows lead through the results, + adds the marked card and Enter opens it', async () => {
  const user = userEvent.setup();
  fakeServer({ [SEARCH]: { prints: [first, second], next: null }, [PRINT]: second });
  show(<SearchScreen />);
  // Set codes end with a plus, so it stays a letter while typing.
  await user.type(field(), 'BS+');
  expect(field().value).toBe('BS+');
  await screen.findByText('Glutschweif');
  await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
  expect(document.activeElement!.textContent).toContain('Glutschweif');
  await user.keyboard('+');
  expect(within(await screen.findByRole('dialog')).getByText('Hinzufügen')).toBeTruthy();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  await user.keyboard('{ArrowUp}');
  expect(document.activeElement!.textContent).toContain('Flammpfote');
  await user.keyboard('{ArrowUp}');
  expect(document.activeElement).toBe(field());
  await user.keyboard('{ArrowDown}{Enter}');
  expect(router.place().path).toBe(cardPath(first.key));
});

test('a hit is a link to its card, so that several can be compared in tabs of their own', async () => {
  fakeServer({ [SEARCH]: { prints: [first], next: null } });
  show(<SearchScreen />);
  await userEvent.type(field(), 'flamm');
  const hit = await screen.findByRole('link', { name: /Flammpfote/ });
  expect(hit.getAttribute('href')).toBe(cardPath(first.key));
});

test('a card that exists in several languages opens in the one that was searched for', async () => {
  const user = userEvent.setup();
  const several = samplePrint({ ...second, langs: ['de', 'en'] });
  fakeServer({ [SEARCH]: { prints: [first, several], next: null } });
  show(<SearchScreen />);
  await user.selectOptions(screen.getByLabelText('Spiel'), 'Pokémon');
  await user.selectOptions(screen.getByLabelText('Sprache'), 'Englisch');
  await user.type(field(), 'glut');
  const pathOf = (name: RegExp) => screen.getByRole('link', { name }).getAttribute('href');
  await screen.findByRole('link', { name: /Glutschweif/ });
  expect(pathOf(/Glutschweif/)).toBe(cardPath(several.key, 'en'));
  expect(pathOf(/Flammpfote/)).toBe(cardPath(first.key));
});

test('before typing there are other ways and what led to a card last time', async () => {
  const user = userEvent.setup();
  fakeServer({ [SEARCH]: { prints: [first], next: null } });
  show(<SearchScreen />);
  expect(screen.getByRole('link', { name: /Alle Sets/ }).getAttribute('href')).toBe('/sets');
  for (const text of ['flamm', 'TST 1', 'Flamm']) {
    await user.clear(field());
    await user.type(field(), text);
    await user.click(await screen.findByText('Flammpfote'));
  }
  await user.clear(field());
  const last = screen.getByText('Zuletzt gesucht').closest('section')!;
  const texts = within(last)
    .getAllByRole('button')
    .map(({ textContent }) => textContent);
  expect(texts.slice(0, 2)).toEqual(['Flamm', 'TST 1']);
  expect(texts).not.toContain('flamm');
  await user.click(within(last).getByText('TST 1'));
  expect(field().value).toBe('TST 1');
});

test('a card the catalogue does not know can be entered with the name typed so far', async () => {
  const user = userEvent.setup();
  fakeServer({ [SEARCH]: { prints: [], next: null } });
  const search = show(<SearchScreen />);
  await user.selectOptions(screen.getByLabelText('Spiel'), 'Cyberpunk');
  await user.type(field(), ' Nachtschwärmer ');
  await user.click(await screen.findByRole('button', { name: 'Selbst eintragen' }));
  expect(router.place().path).toBe('/suchen/eigene');
  search.unmount();
  show(<ManualCardScreen />);
  expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Nachtschwärmer');
  expect(screen.getByLabelText<HTMLSelectElement>('Spiel').value).toBe('cyberpunk');
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Karte' }).checked).toBe(true);
});

test('after a search among products the form is about a product', async () => {
  const user = userEvent.setup();
  fakeServer({ [SEARCH]: { prints: [], next: null } });
  const search = show(<SearchScreen />);
  await user.selectOptions(screen.getByLabelText('Art'), 'Produkte');
  await user.type(field(), 'Messebox');
  await user.click(await screen.findByRole('button', { name: 'Selbst eintragen' }));
  search.unmount();
  show(<ManualCardScreen />);
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Produkt' }).checked).toBe(true);
  expect(screen.queryByLabelText('Nummer')).toBe(null);
});

test('a product is added from the results like a card', async () => {
  const user = userEvent.setup();
  const box = sampleBox();
  const server = fakeServer({
    [SEARCH]: { prints: [box], next: null },
    [PRINT]: box,
    'POST /api/entries': { changeId: 5, rows: [sampleRow({ id: 9, printKey: box.key })], removed: [] },
  });
  show(<SearchScreen />);
  await user.type(field(), 'etb');
  await user.click(await screen.findByRole('button', { name: 'Testset Top-Trainer-Box hinzufügen' }));
  await user.click(await screen.findByRole('button', { name: 'In die Sammlung' }));
  expect(await screen.findByText('1 × Testset Top-Trainer-Box hinzugefügt')).toBeTruthy();
  expect(server.sent('POST /api/entries')[0]!.body).toMatchObject({
    ...{ printKey: box.key, variantKey: 'product', condition: 'SEALED', grader: null, lang: 'de' },
  });
});
