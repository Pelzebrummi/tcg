import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { expect, test } from './kartei.ts';

const SILVARRO = 'pokemon/german/perfect-order/012';
const WEBARAK = 'pokemon/german/perfect-order/001';
const JOHNNY = 'cyberpunk/MS01-WNC/retail/011';
const JOHNNY_BETA = 'cyberpunk/MS01-WNC/beta/011';

/** What the recognition says about a card. */
const seen = (printKey: string, score = 0.9) => ({ printKey, variantKey: null, score });

/** Stands for a photo of a card. What is on it does not matter, the test says what the server recognises. */
const photo = async (background = '#7a8') => ({
  name: 'karte.jpg',
  mimeType: 'image/jpeg',
  buffer: await sharp({ create: { width: 900, height: 1200, channels: 3, background } })
    .jpeg()
    .toBuffer(),
});

/** With a camera it is the small button beside the shutter. WebKit has none on Windows, but one on Linux. */
const photosButton = (page: Page) => page.getByRole('button', { name: /^(Fotos auswählen|Aus Fotos wählen)$/ });

const choosePhotos = async (page: Page, files: Awaited<ReturnType<typeof photo>>[]) => {
  const choosing = page.waitForEvent('filechooser');
  await photosButton(page).click();
  await (await choosing).setFiles(files);
};

/** The message is where the title of the sheet is, and covers nothing one taps. */
const liesOnTheTitle = async (page: Page) => {
  await expect(page.locator('[role="status"] > *').first()).toBeVisible();
  const { covered, ...place } = await page.locator('html').evaluate((root) => {
    const status = root.querySelector('[role="status"]')!;
    const message = status.firstElementChild!.getBoundingClientRect();
    const covered = [...root.querySelectorAll('[role="dialog"] :is(button, input, label)')]
      .filter((control) => {
        const { left, right, top, bottom } = control.getBoundingClientRect();
        return left < message.right && right > message.left && top < message.bottom && bottom > message.top;
      })
      .map((control) => control.textContent);
    return { covered, areaTop: status.parentElement!.getBoundingClientRect().top, bottom: message.bottom };
  });
  expect(covered).toEqual([]);
  // Right at the upper edge iOS 27 looks for the colour of the page.
  expect(place.areaTop).toBeGreaterThanOrEqual(8);
  expect(place.bottom).toBeLessThan(120);
};

const owned = async (page: Page): Promise<{ name: string; quantity: number; lang: string }[]> =>
  (await (await page.request.get('/api/collection')).json()).rows;

test('a photo becomes a card in the collection, but only after confirming it', async ({ open, person }) => {
  await person.nextScan({ certainty: 'sure', candidates: [seen(SILVARRO)] });
  const page = await open('/scannen');
  await choosePhotos(page, [await photo()]);

  const sheet = page.getByRole('dialog', { name: 'Neue Karte' });
  await expect(sheet.getByText('Silvarro ex').first()).toBeVisible();
  await expect(sheet.getByText('4,50 €').first()).toBeVisible();
  expect(await owned(page)).toEqual([]);

  await sheet.getByRole('button', { name: 'Eins mehr' }).click();
  await sheet.getByRole('button', { name: 'In die Sammlung' }).click();
  await expect(page.getByText('2 × Silvarro ex hinzugefügt')).toBeVisible();
  await expect(sheet).toBeHidden();
  expect(await owned(page)).toMatchObject([{ name: 'Silvarro ex', quantity: 2, lang: 'de' }]);
});

test('when the recognition is not sure, one chooses between similar cards', async ({ open, person }) => {
  await person.nextScan({ certainty: 'unsure', candidates: [seen(JOHNNY_BETA, 0.81), seen(JOHNNY, 0.8)] });
  const page = await open('/scannen');
  await choosePhotos(page, [await photo('#a43')]);

  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Das ist nicht eindeutig.')).toBeVisible();
  await sheet.getByRole('button', { name: /Johnny Silverhand.*Welcome to Night City$/ }).click();
  await sheet.getByRole('button', { name: 'In die Sammlung' }).click();
  await expect(page.getByText('1 × Johnny Silverhand hinzugefügt')).toBeVisible();
  expect(await owned(page)).toMatchObject([{ printKey: JOHNNY, quantity: 1 }]);
});

test('the message about a card lies on nothing one taps for the next one', async ({ open, person, isMobile }) => {
  test.skip(!isMobile, 'On the desktop it lies beside the sheet');
  await person.api.patch('/api/settings', { data: { seriesMode: true } });
  for (const card of [SILVARRO, WEBARAK]) await person.nextScan({ certainty: 'sure', candidates: [seen(card)] });
  const page = await open('/scannen');
  await choosePhotos(page, [await photo(), await photo('#a43')]);
  await page.getByRole('button', { name: /^Noch nicht bestätigt/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Silvarro ex', exact: true }).click();
  await sheet.getByRole('button', { name: 'In die Sammlung' }).click();
  await expect(sheet.getByRole('heading', { name: 'Webarak' })).toBeVisible();

  await liesOnTheTitle(page);
});

test('nor does the message about a card from the search', async ({ open, isMobile }) => {
  test.skip(!isMobile, 'On the desktop it lies beside the sheet');
  const page = await open('/suchen');
  await page.getByRole('searchbox').fill('silvarro 012');
  const add = page.getByRole('button', { name: 'Silvarro ex hinzufügen' }).first();
  const sheet = page.getByRole('dialog', { name: 'Hinzufügen' });
  await add.click();
  await sheet.getByRole('button', { name: 'In die Sammlung' }).click();
  await expect(sheet).toBeHidden();
  await add.click();
  await expect(sheet.getByRole('button', { name: 'Eins mehr' })).toBeVisible();
  await liesOnTheTitle(page);
});

test('nor does an older message, even if the sheet is a short one', async ({ open, person, isMobile }) => {
  test.skip(!isMobile, 'On the desktop it lies beside the sheet');
  const { rows } = await person.add({ printKey: SILVARRO, variantKey: 'holo' });
  await person.add({ printKey: 'pokemon/german/perfect-order/120', variantKey: 'holo' });
  const page = await open(`/sammlung/${rows[0]!.id}`);
  await page.getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('Silvarro ex gelöscht')).toBeVisible();
  await page.getByRole('button', { name: /^Nach / }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Mehrere auswählen' })).toBeVisible();
  await liesOnTheTitle(page);
});

test('a photo the server does not know leads to the search', async ({ open, person }) => {
  await person.nextScan({ certainty: 'none', candidates: [] });
  const page = await open('/scannen');
  await choosePhotos(page, [await photo('#555')]);

  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Im Katalog gibt es keine Karte, die so aussieht.')).toBeVisible();
  await sheet.getByRole('searchbox').fill('webarak');
  await sheet
    .getByRole('button', { name: /Webarak/ })
    .first()
    .click();
  await sheet.getByRole('button', { name: 'In die Sammlung' }).click();
  await expect(page.getByText('1 × Webarak hinzugefügt')).toBeVisible();
  expect(await owned(page)).toMatchObject([{ printKey: WEBARAK }]);
});

test('photos taken without a connection wait on the device and are sent later', async ({ open, person, context }) => {
  await person.nextScan({ certainty: 'sure', candidates: [seen(SILVARRO)] });
  const page = await open('/scannen');
  await expect(photosButton(page)).toBeVisible();
  await context.setOffline(true);
  await choosePhotos(page, [await photo('#38c')]);
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('Das Foto wird gesendet, sobald Kartei wieder erreichbar ist.')).toBeVisible();

  await context.setOffline(false);
  await sheet.getByRole('button', { name: 'In die Sammlung' }).click({ timeout: 15_000 });
  await expect(page.getByText('1 × Silvarro ex hinzugefügt')).toBeVisible();
});

test('a discarded photo leaves nothing behind', async ({ open, person }) => {
  await person.nextScan({ certainty: 'sure', candidates: [seen(SILVARRO)] });
  const page = await open('/scannen');
  await choosePhotos(page, [await photo('#c83')]);
  await page.getByRole('dialog', { name: 'Neue Karte' }).getByRole('button', { name: 'Verwerfen' }).click();
  await page.getByRole('dialog', { name: 'Foto verwerfen?' }).getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await owned(page)).toEqual([]);
  expect(await (await page.request.get('/api/scans')).json()).toEqual([]);
});

test.describe('on the desktop', () => {
  // With a service worker the test could not draw the pictures of the cards.
  test.use({ serviceWorkers: 'block' });

  for (const [width, height, least] of [
    [1024, 700, 230],
    [1440, 900, 380],
    [1861, 911, 420],
  ] as const)
    test(`in a window of ${width} by ${height} photo and card are large enough to compare`, async ({
      open,
      person,
      isMobile,
    }) => {
      test.skip(isMobile, 'The phone has no room for it');
      for (const card of [SILVARRO, WEBARAK]) await person.nextScan({ certainty: 'sure', candidates: [seen(card)] });
      const page = await open('/scannen');
      const art = await sharp({ create: { width: 480, height: 670, channels: 3, background: '#db3' } })
        .png()
        .toBuffer();
      await page.route('**/api/img/**', (route) => route.fulfill({ contentType: 'image/png', body: art }));
      await page.setViewportSize({ width, height });
      await choosePhotos(page, [await photo(), await photo('#a43')]);
      const sheet = page.getByRole('dialog', { name: 'Neue Karte' });
      await page.getByRole('button', { name: 'Silvarro ex', exact: true }).click();
      await expect(sheet.getByRole('heading', { name: 'Silvarro ex' })).toBeVisible();

      const own = sheet.getByAltText('Dein Foto');
      // The picture of the card has no name of its own, because the heading says it.
      const found = sheet.locator('img[src^="/api/img/"]').last();
      await expect(found).toBeInViewport({ ratio: 1 });
      await expect(own).toBeInViewport({ ratio: 1 });
      await expect(sheet.getByRole('button', { name: 'Verwerfen' })).toBeInViewport({ ratio: 1 });
      await expect(async () => {
        const [left, right] = [(await own.boundingBox())!, (await found.boundingBox())!];
        expect(left.width).toBeGreaterThan(least);
        expect(Math.abs(left.width - right.width)).toBeLessThan(1);
        expect(Math.abs(left.y - right.y)).toBeLessThan(1);
        expect(right.x).toBeGreaterThan(left.x + left.width);
      }).toPass();

      // What is said about one card covers neither the next one nor what one clicks for it.
      await sheet.getByRole('button', { name: 'In die Sammlung' }).click();
      await expect(sheet.getByRole('heading', { name: 'Webarak' })).toBeVisible();
      const message = page.locator('[role="status"] > *').first();
      await expect(message).toBeVisible();
      await expect(async () => {
        const lies = (await message.boundingBox())!;
        for (const one of [own, found, ...(await sheet.getByRole('button').all())]) {
          const { x, y, ...size } = (await one.boundingBox())!;
          const isApart =
            x >= lies.x + lies.width ||
            x + size.width <= lies.x ||
            y >= lies.y + lies.height ||
            y + size.height <= lies.y;
          expect(isApart, (await one.textContent()) ?? '').toBe(true);
        }
      }).toPass({ timeout: 5000 });
    });
});
