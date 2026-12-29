import { NOW } from '#server/samples.ts';
import { expect, signIn, test } from './kartei.ts';

test('without HTTPS a card can still be added', async ({ page, context, freshServer }, { project }) => {
  test.skip(project.name !== 'desktop', 'Only Chromium can be told where the name leads to');
  const url = freshServer.url.replace('localhost', 'kartei.test');
  await signIn(freshServer, context);
  const { cookies } = await context.storageState();
  await context.addCookies(cookies.map((cookie) => ({ ...cookie, domain: 'kartei.test' })));
  await page.clock.setSystemTime(NOW);
  await page.goto(`${url}/karte/pokemon/german/perfect-order/012`);
  expect(await page.evaluate('isSecureContext')).toBe(false);
  await page.getByRole('button', { name: 'In die Sammlung' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'In die Sammlung' }).click();
  await expect(page.getByText(/in deiner Sammlung|hinzugefügt/i).first()).toBeVisible();
  await page.goto(`${url}/sammlung`);
  await expect(page.getByText('Silvarro ex').first()).toBeVisible();
});
