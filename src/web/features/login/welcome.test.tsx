import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { App } from '../../app/App.tsx';
import { bootstrap, fakeServer, refusal, show } from '../../testing.tsx';
import WelcomeScreen from './WelcomeScreen.tsx';

test('Enter leads to the password, and a wrong one is ready to be typed again', async () => {
  const user = userEvent.setup();
  const server = fakeServer({
    'GET /api/session': { state: 'login', user: null },
    'POST /api/login': refusal(401, 'wrong-login', 'Name oder Passwort stimmt nicht.'),
  });
  show(<WelcomeScreen />);
  await user.type(await screen.findByLabelText('Name'), 'Anna{Enter}');
  expect(server.sent('POST /api/login')).toHaveLength(0);
  const password = screen.getByLabelText<HTMLInputElement>('Passwort');
  expect(document.activeElement).toBe(password);
  await user.keyboard('falsch');
  await user.click(screen.getByRole('button', { name: 'Anmelden' }));
  await screen.findByText('Name oder Passwort stimmt nicht.');
  expect(document.activeElement).toBe(password);
  await user.keyboard('richtig');
  expect(password.value).toBe('richtig');
  expect(server.sent('POST /api/login').map(({ body }) => body)).toEqual([{ name: 'Anna', password: 'falsch' }]);
});

test('says so when the browser does not keep the sign-in, and keeps what was typed', async () => {
  const user = userEvent.setup();
  fakeServer({
    'GET /api/session': { state: 'login', user: null },
    'GET /api/bootstrap': async () => {
      // Long enough for the app to show that it is waiting.
      await new Promise((done) => setTimeout(done, 5));
      return refusal(401, 'login-required', 'Bitte melde dich an.');
    },
    'POST /api/login': { state: 'ready', user: bootstrap.user },
  });
  render(<App />);
  await user.type(await screen.findByLabelText('Name'), 'Anna');
  await user.type(screen.getByLabelText('Passwort'), 'geheim-genug{Enter}');
  await screen.findByText(/dieser Browser hat sie nicht behalten/);
  expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Anna');
});

test('says which entry is missing', async () => {
  const user = userEvent.setup();
  const server = fakeServer({ 'GET /api/session': { state: 'login', user: null } });
  show(<WelcomeScreen />);
  await user.type(await screen.findByLabelText('Passwort'), 'geheim-genug{Enter}');
  expect(screen.getByLabelText('Name').getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(screen.getByLabelText('Name'));
  expect(server.calls).toHaveLength(1);
});

test('a new server gets its first account, once', async () => {
  const user = userEvent.setup();
  const server = fakeServer({
    'GET /api/session': { state: 'setup', user: null },
    // Takes its time, as the real one does with a password.
    'POST /api/setup': () => new Promise(() => {}),
  });
  show(<WelcomeScreen />);
  await user.type(await screen.findByLabelText('Name'), 'Anna');
  await user.type(screen.getByLabelText('Passwort'), 'geheim-genug');
  await user.dblClick(screen.getByRole('button', { name: 'Konto anlegen' }));
  expect(server.sent('POST /api/setup').map(({ body }) => body)).toEqual([{ name: 'Anna', password: 'geheim-genug' }]);
});
