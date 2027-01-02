import { expect, saveReport, test } from './kartei.ts';

const BOX = 'Optimale Ordnung Top-Trainer-Box';
const SEALED_BOX = { printKey: 'pokemon/products/5001/de', variantKey: 'product', condition: 'SEALED' } as const;
const SILVARRO = { printKey: 'pokemon/german/perfect-order/012', variantKey: 'holo' };

test('a sealed box is added twice, and when one of them is opened only the other one keeps its price', async ({
  open,
}) => {
  const page = await open('/suchen');
  await page.getByRole('searchbox').fill('etb');
  await page
    .getByRole('button', { name: `${BOX} hinzufügen` })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Hinzufügen' });
  await expect(sheet.getByRole('radio', { name: /^Versiegelt(?! mit)/ })).toBeChecked();
  await sheet.getByRole('button', { name: 'Eins mehr' }).click();
  await expect(sheet.getByText('120,00 €')).toBeVisible();
  await sheet.getByRole('button', { name: 'In die Sammlung' }).click();
  await expect(page.getByText(`2 × ${BOX} hinzugefügt`)).toBeVisible();

  await page.goto('/sammlung');
  await expect(page.getByText('2 Produkte', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('120,00 €').first()).toBeVisible();
  const { rows } = await (await page.request.get('/api/collection')).json();
  await page.goto(`/sammlung/${rows[0].id}`);
  await page.getByRole('button', { name: 'Bearbeiten' }).click();
  const form = page.getByRole('dialog', { name: 'Bearbeiten' });
  await form.getByRole('radio', { name: /^Geöffnet/ }).click();
  // The quantity has a stepper as well. This one says for how many of them the change is.
  await form.getByRole('button', { name: 'Eins weniger' }).last().click();
  await expect(form.getByText('Das andere bleibt, wie es ist.')).toBeVisible();
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('1 von 2 geändert')).toBeVisible();

  await page.goto('/sammlung');
  await expect(page.getByText('2 Produkte', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('60,00 €').first()).toBeVisible();
  await expect(page.getByRole('button', { name: '1 ohne Preis' })).toBeVisible();
});

test('cards and products are counted apart, shown apart and saved as a table', async ({ open, person, isMobile }) => {
  await person.add({ ...SILVARRO, quantity: 2 });
  await person.add({ ...SEALED_BOX, quantity: 2 });
  const page = await open('/sammlung');
  await expect(page.getByText('2 Karten und 2 Produkte').first()).toBeVisible();
  await expect(page.getByText('129,00 €').first()).toBeVisible();
  await page.getByText('Produkte', { exact: true }).click();
  await expect(page.getByText('Silvarro ex')).toHaveCount(0);
  await expect(page.getByText('120,00 €').first()).toBeVisible();
  await expect(page.getByText(BOX).first()).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Karten 9,00 €' })).toBeVisible();
  await page.getByRole('link', { name: 'Produkte 120,00 €' }).click();
  await expect(page.getByRole('heading', { name: 'Nur Produkte' })).toBeVisible();
  const { content } = await saveReport(page, 'CSV', isMobile);
  const lines = content.toString().trimEnd().split('\r\n');
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain(BOX);
  expect(lines[1]).toContain('120,00');
});

test('the products of a set stand below its cards and do not count among them', async ({ open, person }) => {
  await person.add(SILVARRO);
  await person.add(SEALED_BOX);
  const page = await open('/sets/pokemon/german/perfect-order');
  await expect(page.getByText('1 von 4', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Zu den Produkten' }).click();
  await expect(page.getByText(BOX)).toBeInViewport();
});

test('nothing about products is wider than a narrow phone, also with the largest letters', async ({
  open,
  person,
  isMobile,
}) => {
  test.skip(!isMobile, 'Only about phones');
  await person.add({ ...SILVARRO, quantity: 12 });
  const { rows } = await person.add({ ...SEALED_BOX, quantity: 12 });
  const page = await open('/');
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [path, text] of [
    ['/', '720,00 €'],
    ['/suchen', 'Alle Arten'],
    ['/sammlung', '12 Karten und 12 Produkte'],
    [`/sammlung/${rows[0]!.id}`, 'Versiegelt'],
    ['/karte/pokemon/products/5001/de', 'In die Sammlung'],
    ['/sets/pokemon/german/perfect-order', 'Zu den Produkten'],
    ['/suchen/eigene', 'Was ist es?'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible();
    if (path === '/suchen/eigene') await page.getByText('Produkt', { exact: true }).click();
    const tooWide = await page.locator('html').evaluate((root) => {
      const usual = root.scrollWidth - root.clientWidth;
      root.style.fontSize = '53px';
      return [usual, root.scrollWidth - root.clientWidth];
    });
    expect(tooWide, path).toEqual([0, 0]);
  }
});
