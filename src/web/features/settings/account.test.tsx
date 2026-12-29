import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import type { UserInfo } from '#shared/api.ts';
import { type Call, fakeServer, refusal, show } from '../../testing.tsx';
import AccountScreen from './AccountScreen.tsx';

const anna: UserInfo = { id: 1, name: 'Anna', admin: true };
const ben: UserInfo = { id: 2, name: 'Ben', admin: false };
const sakura: UserInfo = { id: 3, name: 'さくら', admin: false };
const done = () => new Response(null, { status: 204 });

const openSheet = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => {
  await user.click(await screen.findByRole('button', { name }));
  return within(await screen.findByRole('dialog'));
};

test('the own password is changed with the old one and a repetition', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ 'GET /api/users': [anna], 'POST /api/password': done });
  show(<AccountScreen />);
  const sheet = await openSheet(user, 'Passwort ändern');
  await user.type(sheet.getByLabelText('Bisheriges Passwort'), 'altes-passwort');
  await user.type(sheet.getByLabelText('Neues Passwort'), 'neues-passwort');
  await user.type(sheet.getByLabelText('Neues Passwort wiederholen'), 'neues-pass');
  await user.click(sheet.getByRole('button', { name: 'Passwort ändern' }));
  expect(sheet.getByText('Die beiden neuen Passwörter sind verschieden.')).toBeTruthy();
  expect(server.sent('POST /api/password')).toHaveLength(0);

  await user.type(sheet.getByLabelText('Neues Passwort wiederholen'), 'wort');
  await user.click(sheet.getByRole('button', { name: 'Passwort ändern' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  expect(server.sent('POST /api/password').map(({ body }) => body)).toEqual([
    { current: 'altes-passwort', next: 'neues-passwort' },
  ]);
  expect(await screen.findByText('Passwort geändert')).toBeTruthy();
});

test('a wrong old password is marked where it was typed', async () => {
  const user = userEvent.setup();
  fakeServer({
    'GET /api/users': [anna],
    'POST /api/password': refusal(400, 'wrong-password', 'Das bisherige Passwort stimmt nicht.'),
  });
  show(<AccountScreen />);
  const sheet = await openSheet(user, 'Passwort ändern');
  const old = sheet.getByLabelText('Bisheriges Passwort');
  // Enter leads to the next line until all are filled in.
  await user.type(old, 'falsch{Enter}');
  await user.keyboard('neues-passwort{Enter}');
  await user.keyboard('neues-passwort');
  expect(sheet.getByLabelText<HTMLInputElement>('Neues Passwort wiederholen').value).toBe('neues-passwort');
  await user.click(sheet.getByRole('button', { name: 'Passwort ändern' }));
  await sheet.findByText('Das bisherige Passwort stimmt nicht.');
  expect(old.getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(old);
  expect(sheet.getByLabelText('Neues Passwort').getAttribute('aria-invalid')).toBe(null);
});

test('whoever is no administrator sees only the own account and asks for nothing else', async () => {
  const server = fakeServer({ 'GET /api/users': refusal(403, 'admin-only', 'Das darf nur das Hauptkonto.') });
  show(<AccountScreen />, { user: ben });
  expect(await screen.findByText('Ben')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Passwort ändern' })).toBeTruthy();
  expect(screen.queryByText('Weitere Konten')).toBe(null);
  expect(screen.queryByRole('button', { name: 'Konto anlegen' })).toBe(null);
  expect(server.calls).toEqual([]);
});

test('an administrator creates an account, which is there at once', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ 'GET /api/users': [anna] });
  server.on('POST /api/users', ({ body }: Call) =>
    body.name === 'Anna'
      ? refusal(409, 'conflict', 'Diesen Namen gibt es schon.')
      : Response.json({ ...ben, name: body.name }, { status: 201 }),
  );
  show(<AccountScreen />);
  const sheet = await openSheet(user, 'Konto anlegen');
  const name = sheet.getByLabelText('Name');
  await user.type(name, 'Anna');
  await user.type(sheet.getByLabelText('Passwort'), 'kurz');
  await user.click(sheet.getByRole('button', { name: 'Konto anlegen' }));
  expect(sheet.getByText('Das Passwort braucht mindestens 8 Zeichen.')).toBeTruthy();
  await user.type(sheet.getByLabelText('Passwort'), '-genug');
  await user.click(sheet.getByRole('button', { name: 'Konto anlegen' }));
  expect(await sheet.findByText('Diesen Namen gibt es schon.')).toBeTruthy();
  await user.clear(name);
  await user.type(name, 'Ben');
  await user.click(sheet.getByRole('button', { name: 'Konto anlegen' }));
  expect(await screen.findByRole('button', { name: 'Ben' })).toBeTruthy();
  expect(server.sent('POST /api/users').at(-1)!.body).toEqual({ name: 'Ben', password: 'kurz-genug' });
});

test('another account gets a new password without its old one', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ 'GET /api/users': [anna, ben], 'POST /api/users/2/password': done });
  show(<AccountScreen />);
  const sheet = await openSheet(user, 'Ben');
  await user.click(sheet.getByRole('button', { name: 'Neues Passwort vergeben' }));
  await user.type(await sheet.findByLabelText('Neues Passwort'), 'frisch-gewürfelt');
  await user.click(sheet.getByRole('button', { name: 'Speichern' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  expect(server.sent('POST /api/users/2/password')[0]!.body).toEqual({ next: 'frisch-gewürfelt' });
});

test('an account is deleted only after its name was typed', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ 'GET /api/users': [anna, ben, sakura], 'DELETE /api/users/3': done });
  show(<AccountScreen />);
  const sheet = await openSheet(user, 'さくら');
  await user.click(sheet.getByRole('button', { name: 'Konto löschen' }));
  // What is lost is said before the button can be used.
  expect(await sheet.findByText(/endgültig gelöscht/)).toBeTruthy();
  const remove = sheet.getByRole<HTMLButtonElement>('button', { name: 'Endgültig löschen' });
  expect(remove.disabled).toBe(true);
  const field = sheet.getByRole('textbox');
  await user.type(field, 'Ben{Enter}');
  expect(remove.disabled).toBe(true);
  expect(server.sent('DELETE /api/users/3')).toHaveLength(0);
  await user.clear(field);
  await user.type(field, 'さくら ');
  await user.click(remove);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'さくら' })).toBe(null));
  expect(server.sent('DELETE /api/users/3')).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Ben' })).toBeTruthy();
});

test('an answer that comes after the sheet was closed is still reported, and closes nothing else', async () => {
  const user = userEvent.setup();
  let refuse = () => {};
  const server = fakeServer({ 'GET /api/users': [anna, ben] });
  server.on(
    'POST /api/users/2/password',
    () =>
      new Promise((resolve) => {
        refuse = () => resolve(refusal(404, 'not-found', 'Dieses Konto gibt es nicht.'));
      }),
  );
  show(<AccountScreen />);
  const sheet = await openSheet(user, 'Ben');
  await user.click(sheet.getByRole('button', { name: 'Neues Passwort vergeben' }));
  await user.type(await sheet.findByLabelText('Neues Passwort'), 'frisch-gewürfelt');
  await user.click(sheet.getByRole('button', { name: 'Speichern' }));
  await user.click(sheet.getByRole('button', { name: 'Schließen' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  await openSheet(user, 'Passwort ändern');
  refuse();
  expect(await screen.findByText('Dieses Konto gibt es nicht.')).toBeTruthy();
  expect(screen.getByRole('dialog', { name: 'Passwort ändern' })).toBeTruthy();
});
