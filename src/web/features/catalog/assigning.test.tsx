import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { router } from '../../app/router.ts';
import {
  type Call,
  fakeServer,
  lookAround,
  sampleBox,
  samplePrint,
  setCollection,
  settings,
  show,
} from '../../testing.tsx';
import AssignScreen from './AssignScreen.tsx';

const wrong = sampleRow({ id: 7, quantity: 2, updatedAt: 't7' });
const right = samplePrint({ key: 'pokemon/german/testset/002', name: 'Glutschweif', number: '002/100' });
const server = () =>
  fakeServer({
    'GET /api/catalog/search': { prints: [right], next: null },
    'GET /api/catalog/print': right,
  });
/** Opens the screen the way the page of the entry does. */
const start = (change = {}) => {
  act(() => {
    router.replace('/sammlung/7');
    router.push('/suchen/fuer/7');
  });
  show(<AssignScreen entryId="7" />, change);
};

test('an entry moves to the picked card and merges with the one that is already there', async () => {
  const user = userEvent.setup();
  const twin = sampleRow({ id: 9, printKey: right.key, name: 'Glutschweif', variantKey: 'reverse', quantity: 1 });
  const fake = server();
  fake.on('PATCH /api/entries/7', { changeId: 5, rows: [{ ...twin, quantity: 3 }], removed: [7] });
  fake.on('POST /api/changes/5/undo', { changeId: 6, rows: [wrong, twin], removed: [] });
  setCollection([wrong, twin]);
  start();
  expect(within(screen.getByText('Dieser Eintrag').closest('section')!).getByText('Flammpfote')).toBeTruthy();
  const asked = ({ url }: Call) => Object.fromEntries(new URL(url, 'http://x').searchParams);
  await user.click(await screen.findByText('Glutschweif'));
  expect(asked(fake.sent('GET /api/catalog/search')[0]!)).toMatchObject({
    q: 'Flammpfote',
    game: 'pokemon',
    lang: 'de',
  });

  const sheet = await screen.findByRole('dialog');
  expect(await within(sheet).findByText('Bisher')).toBeTruthy();
  expect(within(sheet).getByText('Flammpfote', { selector: 'strong' })).toBeTruthy();
  await user.click(within(sheet).getByRole('radio', { name: /Reverse Holo/ }));
  await user.click(within(sheet).getByRole('button', { name: 'Zuordnen' }));
  await waitFor(() => expect(router.place().path).toBe('/sammlung/9'));
  expect(fake.sent('PATCH /api/entries/7')[0]!.body).toEqual({
    printKey: right.key,
    variantKey: 'reverse',
    lang: 'de',
    seen: 't7',
  });
  await user.click(await screen.findByRole('button', { name: 'Rückgängig' }));
  await waitFor(() => expect(fake.sent('POST /api/changes/5/undo')).toHaveLength(1));
});

test('the language chosen above the search goes with the card, without a choice the one of the entry stays', async () => {
  const user = userEvent.setup();
  const heist = samplePrint({ key: 'cyberpunk/retail/070', game: 'cyberpunk', lang: 'en', langs: ['en', 'fr'] });
  fakeServer({ 'GET /api/catalog/search': { prints: [heist], next: null }, 'GET /api/catalog/print': heist });
  const variantKey = heist.variants[0]!.key;
  setCollection([sampleRow({ id: 7, game: 'cyberpunk', lang: 'en', printKey: heist.key, variantKey })]);
  start();
  const pick = async (lang: string) => {
    await user.selectOptions(screen.getByLabelText('Sprache'), lang);
    await user.click((await screen.findAllByRole('button', { name: /Flammpfote/ })).at(-1)!);
    const sheet = within(await screen.findByRole('dialog'));
    return (await sheet.findByLabelText<HTMLSelectElement>('Sprache')).selectedOptions[0]!.textContent;
  };
  expect(await pick('Französisch')).toBe('Französisch');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Zuordnen' }).disabled).toBe(false);
  act(() => router.closeSheet());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  expect(await pick('Alle Sprachen')).toBe('Englisch');
});

test('nothing can be changed any more while a card is being assigned', async () => {
  const user = userEvent.setup();
  let finish = (_: unknown) => {};
  server().on('PATCH /api/entries/7', () => new Promise((resolve) => (finish = resolve)));
  setCollection([wrong]);
  start();
  await user.click(await screen.findByText('Glutschweif'));
  const variant = await screen.findByRole('radio', { name: /Reverse Holo/ });
  expect(variant.closest('[inert]')).toBe(null);
  await user.click(screen.getByRole('button', { name: 'Zuordnen' }));
  await waitFor(() => expect(variant.closest('[inert]')).toBeTruthy());
  finish({ changeId: 5, rows: [{ ...wrong, printKey: right.key }], removed: [] });
  await waitFor(() => expect(router.place().path).toBe('/sammlung/7'));
});

test('an answer that got lost is asked for again, and the entry is not said to be gone', async () => {
  const user = userEvent.setup();
  const twin = sampleRow({ id: 9, printKey: right.key, name: 'Glutschweif', quantity: 1 });
  const fake = server();
  fake.on('PATCH /api/entries/7', new Response('Bad gateway', { status: 502 }));
  setCollection([wrong, twin]);
  start();
  await user.click(await screen.findByText('Glutschweif'));
  await user.click(await screen.findByRole('button', { name: 'Zuordnen' }));
  await screen.findByText(/nicht bereit/);
  fake.on('PATCH /api/entries/7', { changeId: 5, rows: [{ ...twin, quantity: 3 }], removed: [7] });
  lookAround();
  await user.click(screen.getByRole('button', { name: 'Zuordnen' }));
  await waitFor(() => expect(router.place().path).toBe('/sammlung/9'));
  const [first, again] = fake.sent('PATCH /api/entries/7');
  expect(first!.id).toBeTruthy();
  expect(again!.id).toBe(first!.id);
});

test('a card entered by hand is linked once the catalogue knows it', async () => {
  const user = userEvent.setup();
  const byHand = sampleRow({ id: 7, printKey: 'manual/x', variantKey: 'standard', name: 'Glutschweif', ownPrice: 900 });
  const fake = server();
  fake.on('PATCH /api/entries/7', { changeId: 5, rows: [{ ...byHand, printKey: right.key }], removed: [] });
  setCollection([byHand]);
  start();
  await user.click(await screen.findByRole('button', { name: /Glutschweif/ }));
  const button = await screen.findByRole('button', { name: 'Zuordnen' });
  expect(within(button.parentElement!).getByText('9,00 €')).toBeTruthy();
  await user.click(button);
  await waitFor(() => expect(router.place().path).toBe('/sammlung/7'));
  expect(fake.sent('PATCH /api/entries/7')[0]!.body).toMatchObject({ printKey: right.key, variantKey: 'normal' });
  expect(await screen.findByText('Karte zugeordnet')).toBeTruthy();
});

const kindAsked = (fake: ReturnType<typeof fakeServer>) =>
  new URL(fake.sent('GET /api/catalog/search')[0]!.url, 'http://x').searchParams.get('kind');

test('a product is looked for among products', async () => {
  const user = userEvent.setup();
  const other = sampleBox({ product: 'display' });
  const box = sampleProduct({ id: 7, condition: 'DAMAGED' });
  const fake = fakeServer({
    'GET /api/catalog/search': { prints: [other], next: null },
    'GET /api/catalog/print': other,
    'PATCH /api/entries/7': { changeId: 5, rows: [{ ...box, printKey: other.key }], removed: [] },
  });
  setCollection([box]);
  start();
  expect(screen.getByRole('heading', { level: 1, name: 'Anderes Produkt zuordnen' })).toBeTruthy();
  expect(screen.getByText('Dieser Eintrag').closest('section')!.textContent).toContain('Versiegelt mit Schäden');
  await user.click(await screen.findByRole('button', { name: /Testset Display/ }));
  expect(kindAsked(fake)).toBe('product');
  const sheet = within(await screen.findByRole('dialog', { name: 'Produkt zuordnen' }));
  // Both are products, so nothing changes about the state.
  expect(sheet.queryByText(/Zustand/)).toBe(null);
  await user.click(await sheet.findByRole('button', { name: 'Zuordnen' }));
  expect(await screen.findByText('Produkt zugeordnet')).toBeTruthy();
});

test('a card is looked for among cards, unless it was typed in when there was nothing else', async () => {
  const fake = server();
  setCollection([wrong]);
  start();
  await screen.findByText('Glutschweif');
  expect(kindAsked(fake)).toBe('card');
});

test('what was entered by hand as a card can turn out to be a product, and says what becomes of its state', async () => {
  const user = userEvent.setup();
  const box = sampleBox();
  const byHand = sampleRow({
    ...{ id: 7, printKey: 'manual/x', variantKey: 'standard', name: 'Testset ETB', number: null },
    ...{ condition: 'GD', price: { value: null, origin: null, day: null, flags: [] } },
  });
  const fake = fakeServer({
    'GET /api/catalog/search': { prints: [box], next: null },
    'GET /api/catalog/print': box,
    'PATCH /api/entries/7': { changeId: 5, rows: [sampleProduct({ id: 7 })], removed: [] },
  });
  setCollection([byHand]);
  const factors = { ...settings.factors, on: true };
  start({ settings: { ...settings, factors } });
  await user.click(await screen.findByRole('button', { name: /Testset Top-Trainer-Box/ }));
  expect(kindAsked(fake)).toBe(null);
  const button = await screen.findByRole('button', { name: 'Zuordnen' });
  expect(screen.getByText('Als Zustand gilt danach „Versiegelt“.')).toBeTruthy();
  // And not with the deduction for a card in this condition.
  expect(within(button.parentElement!).getByText('60,00 €')).toBeTruthy();
  await user.click(button);
  expect(await screen.findByText('Produkt zugeordnet')).toBeTruthy();
});

test('without a text the search says what it needs', async () => {
  const user = userEvent.setup();
  server();
  setCollection([wrong]);
  start();
  await user.clear(screen.getByPlaceholderText('Name, Set oder Nummer'));
  expect(screen.getByText('Welche Karte ist es?')).toBeTruthy();
  expect(screen.queryByText('Nichts gefunden')).toBe(null);
});

test('the same card cannot be assigned again, and an entry that is gone says so', async () => {
  const user = userEvent.setup();
  server();
  setCollection([{ ...wrong, printKey: right.key }]);
  start();
  await user.click(await screen.findByText('Glutschweif'));
  const button = await screen.findByRole<HTMLButtonElement>('button', { name: 'Zuordnen' });
  expect(button.disabled).toBe(true);
  await user.click(screen.getByRole('radio', { name: /Reverse Holo/ }));
  expect(button.disabled).toBe(false);
  act(() => router.closeSheet());
  show(<AssignScreen entryId="8" />);
  expect(screen.getByText('Diesen Eintrag gibt es nicht mehr')).toBeTruthy();
});
