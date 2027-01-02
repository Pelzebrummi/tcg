import { useQuery } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import type { Bootstrap } from '#shared/api.ts';
import { BootstrapContext, bootstrapQuery, type SettingsChange } from '../../app/queries.ts';
import { bootstrap, type Call, fakeServer, refusal, settings, show } from '../../testing.tsx';
import SettingsScreen from './SettingsScreen.tsx';

/** The screen with the settings the app holds at the moment, so that a change shows. */
const Live = () => {
  const { data } = useQuery(bootstrapQuery);
  return (
    data && (
      <BootstrapContext value={data}>
        <SettingsScreen />
      </BootstrapContext>
    )
  );
};

const open = async (stored: Partial<Bootstrap> = {}) => {
  const server = fakeServer({ 'GET /api/bootstrap': { ...bootstrap, ...stored } });
  show(<Live />);
  await screen.findByRole('heading', { name: 'Einstellungen' });
  return server;
};
const sent = (server: Awaited<ReturnType<typeof open>>) => server.sent('PATCH /api/settings').map(({ body }) => body);

test('a change saves by itself, shows at once and sends nothing else', async () => {
  const user = userEvent.setup();
  const server = await open();
  const answer = Promise.withResolvers<void>();
  server.on('PATCH /api/settings', async ({ body }: Call) => {
    await answer.promise;
    return { ...settings, ...body };
  });
  await user.click(screen.getByRole('radio', { name: 'Dunkel' }));
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Dunkel' }).checked).toBe(true);
  await waitFor(() => expect(sent(server)).toEqual([{ theme: 'dark' }]));
  answer.resolve();
  await waitFor(() => expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Dunkel' }).checked).toBe(true));
});

test('a refused change goes back and says why', async () => {
  const user = userEvent.setup();
  const server = await open();
  server.on('PATCH /api/settings', refusal(500, 'internal', 'Das ließ sich nicht speichern.'));
  const photos = screen.getByRole<HTMLInputElement>('switch', { name: 'Fotos behalten' });
  expect(photos.checked).toBe(true);
  await user.click(photos);
  expect(await screen.findByText('Das ließ sich nicht speichern.')).toBeTruthy();
  expect(photos.checked).toBe(true);
});

test('the preferred language is chosen per game', async () => {
  const [pokemon, ...others] = bootstrap.games;
  const oneLanguage = others.map((game) => ({ ...game, languages: game.languages.slice(0, 1) }));
  const server = await open({ games: [pokemon!, ...oneLanguage] });
  server.on('PATCH /api/settings', ({ body }: Call) => ({ ...settings, ...body }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Pokémon' }), { target: { value: 'ja' } });
  await waitFor(() => expect(sent(server)).toEqual([{ preferredLang: { pokemon: 'ja' } }]));
  // A game with a single language leaves nothing to choose.
  expect(screen.queryByRole('combobox', { name: others[0]!.name })).toBe(null);
});

test('deductions are off, explained, and entered as what is taken off', async () => {
  const user = userEvent.setup();
  const server = await open();
  server.on('PATCH /api/settings', ({ body }: Call) => {
    const { factors } = body as SettingsChange;
    return { ...settings, factors: { on: true, percent: { ...settings.factors.percent, ...factors?.percent } } };
  });
  const apply = screen.getByRole<HTMLInputElement>('switch', { name: 'Abschläge anwenden' });
  expect(apply.checked).toBe(false);
  expect(screen.getByText(/deine eigene Schätzung/)).toBeTruthy();
  expect(screen.queryByRole('combobox', { name: 'Good' })).toBe(null);
  await user.click(apply);
  const good = await screen.findByRole<HTMLSelectElement>('combobox', { name: 'Good' });
  expect(within(good).getByRole<HTMLOptionElement>('option', { selected: true }).text).toBe('35 %');
  fireEvent.change(good, { target: { value: '60' } });
  await waitFor(() => expect(sent(server)).toEqual([{ factors: { on: true } }, { factors: { percent: { GD: 60 } } }]));
  expect(within(good).getByRole<HTMLOptionElement>('option', { selected: true }).text).toBe('40 %');
});

test('the deductions also have one for damaged products, and none for what has no market price or no damage', async () => {
  const user = userEvent.setup();
  const server = await open({ settings: { ...settings, factors: { ...settings.factors, on: true } } });
  server.on('PATCH /api/settings', () => settings);
  const damaged = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Versiegelt mit Schäden' });
  expect(within(damaged).getByRole<HTMLOptionElement>('option', { selected: true }).text).toBe('20 %');
  expect(screen.queryByRole('combobox', { name: 'Versiegelt' })).toBe(null);
  expect(screen.queryByRole('combobox', { name: 'Geöffnet' })).toBe(null);
  await user.selectOptions(damaged, '30 %');
  await waitFor(() => expect(sent(server)).toEqual([{ factors: { percent: { DAMAGED: 70 } } }]));
});

test('a deduction between the offered steps stays what it is', async () => {
  const factors = { on: true, percent: { ...settings.factors.percent, LP: 47 } };
  await open({ settings: { ...settings, factors } });
  const played = screen.getByRole('combobox', { name: 'Light Played' });
  expect(within(played).getByRole<HTMLOptionElement>('option', { selected: true }).text).toBe('53 %');
});
