import { NOW } from '#server/samples.ts';
import { expect, signIn, test } from './kartei.ts';

test('the app starts and shows the collection while the server is away', async ({ page, context, freshServer }) => {
  const person = await signIn(freshServer, context);
  await person.add({ printKey: 'pokemon/german/perfect-order/120', variantKey: 'holo', quantity: 2 });
  await page.clock.setSystemTime(NOW);
  await page.goto(`${freshServer.url}/sammlung`);
  await expect(page.getByText('Mega-Zygarde ex').first()).toBeVisible();
  // The files of the app are stored in the background, and the collection is written to the device after a moment.
  await page.evaluate('navigator.serviceWorker.ready.then(() => null)');
  await page.waitForTimeout(2500);

  await freshServer.stop();
  await page.reload();
  await expect(page.getByText('Mega-Zygarde ex').first()).toBeVisible();
  await expect(page.getByText(/^Nicht verbunden/)).toBeVisible();
});
