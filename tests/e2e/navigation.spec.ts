import { expect, test } from './kartei.ts';

test('every screen under Mehr opens and leads back', async ({ open }) => {
  const page = await open('/mehr');
  const links = page.getByRole('main').getByRole('link');
  await expect(links.first()).toBeVisible();
  const paths = await links.evaluateAll((all) => all.map((link) => link.getAttribute('href')!));
  const own = paths.filter((path) => path.startsWith('/'));
  expect(own.length).toBeGreaterThan(3);
  for (const path of own) {
    await page.locator(`main a[href="${path}"]`).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Mehr');
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Mehr' })).toBeVisible();
  }
});
