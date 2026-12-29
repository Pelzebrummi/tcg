import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';
import { sampleRow } from '#shared/report/sample.ts';
import { router } from '../../app/router.ts';
import { fakeServer, refusal, setCollection, show } from '../../testing.tsx';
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
    manual: { game: 'pokemon', name: 'Sonderdruck', setName: 'Messe 2026', number: null, rarity: null },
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
  await user.type(screen.getByLabelText('Eigener Preis'), '3');
  unmount();
  show(<ManualCardScreen />);
  expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Sonderdruck');
  await user.click(save());
  await waitFor(() => expect(server.sent(ADD)).toHaveLength(1));
  expect(server.sent(ADD)[0]!.body.ownPrice).toBe(300);
  act(() => router.push('/sets'));
  finish({ changeId: 5, rows: [sampleRow({ id: 9 })], removed: [] });
  expect(await screen.findByText('1 × Sonderdruck hinzugefügt')).toBeTruthy();
  expect(router.place().path).toBe('/sets');
});
