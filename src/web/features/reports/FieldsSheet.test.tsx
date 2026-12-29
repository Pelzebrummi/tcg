import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { router } from '../../app/router.ts';
import { reportPath } from './link.ts';
import { config, heading, openEvaluation, shownView } from './testing.tsx';

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const levels = () =>
  within(screen.getByRole('dialog'))
    .getAllByRole('button', { name: /verschieben/ })
    .map((handle) => handle.getAttribute('aria-label')!.replace(/ verschieben.*/, ''));

test('levels are chosen in the order of the taps, at most four, and the report follows at once', async () => {
  const { user } = await openEvaluation(reportPath(config()));
  const { key } = router.place();
  await user.click(await button('Gruppen'));
  for (const name of ['Spiel', 'Sprache', 'Set', 'Zustand', 'Variante'])
    await user.click(await screen.findByRole('checkbox', { name: new RegExp(`^${name}`) }));
  expect(shownView().config.groupBy).toEqual(['game', 'lang', 'set', 'condition']);
  expect(await screen.findByText(/Mehr als vier Ebenen/)).toBeTruthy();
  expect(levels()).toEqual(['Spiel', 'Sprache', 'Set', 'Zustand']);
  await user.click(await button('Sprache entfernen'));
  expect(shownView().config.groupBy).toEqual(['game', 'set', 'condition']);
  await user.click(await button('Fertig'));
  await waitFor(() => expect(router.place().sheets).toHaveLength(0));
  await screen.findByRole('heading', { name: 'Nach Spiel' });
  expect(router.place().key).toBe(key);
});

test('the order can be changed with the finger and with the arrow keys', async () => {
  const { user } = await openEvaluation(reportPath(config({ groupBy: ['game', 'set', 'rarity'] })));
  await user.click(await button(/^Gruppiert nach/));
  const handle = await button(/^Seltenheit verschieben/);
  Object.defineProperty(handle.closest('li')!, 'offsetHeight', { value: 50 });
  handle.setPointerCapture = () => {};
  fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientY: 500 });
  fireEvent.pointerMove(handle, { pointerId: 1, clientY: 200 });
  fireEvent.pointerUp(handle, { pointerId: 1, clientY: 200 });
  await waitFor(() => expect(shownView().config.groupBy).toEqual(['rarity', 'game', 'set']));

  act(() => screen.getByRole('button', { name: /^Seltenheit verschieben/ }).focus());
  await user.keyboard('{ArrowDown}');
  expect(shownView().config.groupBy).toEqual(['game', 'rarity', 'set']);
  expect(screen.getByText('Seltenheit: Platz 2 von 3')).toBeTruthy();
  expect(document.activeElement!.getAttribute('aria-label')).toMatch(/^Seltenheit/);
  expect(levels()).toEqual(['Spiel', 'Seltenheit', 'Set']);
});

test('on the phone only columns can be chosen that its rows do not show anyway', async () => {
  const { user } = await openEvaluation(reportPath(config()));
  await user.click(await button('Spalten'));
  expect(levels()).toEqual(['Stückzahl', 'Wert']);
  await user.click(await screen.findByRole('checkbox', { name: 'Lagerort' }));
  expect(shownView().config.columns).toEqual(['name', 'set', 'number', 'lang', 'quantity', 'value', 'location']);
  await user.click(await button('Zurücksetzen'));
  expect(shownView().config.columns).toEqual(config().columns);
});

test('a table never loses its last column', async () => {
  const { user } = await openEvaluation(reportPath(config({ columns: ['name', 'value'] })), { device: 'desktop' });
  await user.click(await button('Spalten'));
  await user.click(await button('Wert entfernen'));
  expect(shownView().config.columns).toEqual(['name']);
  expect((await button('Name entfernen')).hasAttribute('disabled')).toBe(true);
  await user.click(await screen.findByRole('checkbox', { name: 'Name' }));
  expect(shownView().config.columns).toEqual(['name']);
});

test('the order is chosen with its direction and a second criterion', async () => {
  const { user } = await openEvaluation(reportPath(config()));
  await heading('Alle Karten');
  await user.click(await button(/^Sortiert nach/));
  await user.selectOptions(await screen.findByLabelText('Sortieren nach'), 'Name');
  expect(shownView().config.sort).toEqual([{ field: 'name', dir: 'asc' }]);
  await user.selectOptions(screen.getByLabelText('Reihenfolge'), 'Z bis A');
  await user.selectOptions(screen.getByLabelText('Danach'), 'Wert');
  expect(shownView().config.sort).toEqual([
    { field: 'name', dir: 'desc' },
    { field: 'value', dir: 'desc' },
  ]);
  await user.selectOptions(screen.getByLabelText('Sortieren nach'), 'Wert');
  expect(shownView().config.sort).toEqual([{ field: 'value', dir: 'desc' }]);
});
