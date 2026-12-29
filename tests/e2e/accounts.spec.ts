import { NOW } from '#server/samples.ts';
import { expect, test } from './kartei.ts';

test('the first start creates the account and leads into the app', async ({ page, freshServer }) => {
  await page.clock.setSystemTime(NOW);
  await page.goto(freshServer.url);
  await page.getByLabel('Name').fill('Anna');
  await page.getByLabel('Passwort', { exact: true }).fill('geheim-genug');
  await page.getByRole('button', { name: /Konto anlegen/ }).click();
  await expect(page.getByRole('heading', { name: 'Übersicht' })).toBeVisible();
});

test('a wrong password is refused, the right one leads to the screen that was asked for', async ({ page, person }) => {
  await page.context().clearCookies();
  await page.goto('/mehr');
  await page.getByLabel('Name').fill(person.name);
  await page.getByLabel('Passwort', { exact: true }).fill('falsch-geraten');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByText(/stimmt nicht|stimmen nicht|falsch/)).toBeVisible();
  await page.getByLabel('Passwort', { exact: true }).fill(person.password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Mehr' })).toBeVisible();
});

test('nobody sees the cards of another person', async ({ open, person, browser, server }) => {
  const { rows } = await person.add({ printKey: 'pokemon/german/perfect-order/120', variantKey: 'holo' });
  const page = await open('/sammlung');
  await expect(page.getByText('Mega-Zygarde ex').first()).toBeVisible();

  const stranger = await browser.newContext({ baseURL: server.url });
  const admin = await stranger.request.post('/api/login', { data: { name: 'Verwaltung', password: 'geheim-genug' } });
  expect(admin.ok()).toBe(true);
  const other = await stranger.newPage();
  await other.goto(`/sammlung/${rows[0]!.id}`);
  await expect(other.getByText('Mega-Zygarde ex')).toHaveCount(0);
  expect(
    (await stranger.request.patch(`/api/entries/${rows[0]!.id}`, { data: { quantity: 9, seen: '' } })).status(),
  ).toBe(404);
  await stranger.close();
});
