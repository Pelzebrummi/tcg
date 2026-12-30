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

test('whoever goes back before a screen has come in sees it slide out again', async ({ open, page, isMobile }) => {
  test.skip(!isMobile, 'On the desktop screens do not travel');
  await open('/mehr');
  await expect(page.getByRole('link', { name: /^Einstellungen/ })).toBeVisible();
  const movements = await page.evaluate(`(async () => {
    const isSeen = async (name) => {
      for (let picture = 1; picture <= 100; picture++) {
        await new Promise(requestAnimationFrame);
        if (document.getAnimations().some(({ animationName }) => animationName === name)) return true;
      }
      return false;
    };
    [...document.querySelectorAll('main a')].find((link) => link.textContent.startsWith('Einstellungen')).click();
    const isIn = await isSeen('slide-in');
    history.back();
    return [isIn, await isSeen('slide-out')];
  })()`);
  expect(movements).toEqual([true, true]);
  await expect(page.locator('html')).not.toHaveAttribute('data-motion');
});

test('the way back, the tabs and a reload lead to where one was', async ({ open, person, isMobile }) => {
  for (let box = 1; box <= 40; box++)
    await person.add({ printKey: 'pokemon/german/perfect-order/012', variantKey: 'holo', location: `Kiste ${box}` });
  const page = await open('/sammlung');
  const title = page.getByRole('heading', { level: 1 });
  const cards = page.locator('main a[href^="/sammlung/"]');
  /** The first card in the middle of the screen, and how far down it is. The list draws its lines while scrolling. */
  const cardOnScreen = () =>
    cards.evaluateAll((links) => {
      const link = links.find((entry) => entry.getBoundingClientRect().top > 300);
      return link && { path: link.getAttribute('href'), top: Math.round(link.getBoundingClientRect().top) };
    });
  await expect(cards.first()).toBeVisible();
  await page.evaluate('scrollTo(0, 500)');
  await expect.poll(cardOnScreen).toBeTruthy();
  const was = await cardOnScreen();
  // With room for it, a single click only shows the card beside the table.
  await page.locator(`a[href="${was!.path}"]`).click({ clickCount: isMobile ? 1 : 2 });
  await expect(title).toHaveText('Silvarro ex');

  if (isMobile) {
    const tabs = page.getByRole('navigation', { name: 'Bereiche' });
    await tabs.getByRole('link', { name: 'Auswertung' }).tap();
    await expect(title).toHaveText('Auswertung');
    await tabs.getByRole('link', { name: 'Sammlung' }).tap();
    await expect(title).toHaveText('Silvarro ex');
  }
  await page.goBack();
  await expect(title).toHaveText('Sammlung');
  await expect.poll(cardOnScreen).toEqual(was);
  await page.reload();
  await expect.poll(cardOnScreen).toEqual(was);
});
