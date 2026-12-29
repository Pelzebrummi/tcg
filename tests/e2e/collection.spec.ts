import type { Page } from '@playwright/test';
import { expect, test } from './kartei.ts';

const SILVARRO = { printKey: 'pokemon/german/perfect-order/012', variantKey: 'holo' };
const ZYGARDE = { printKey: 'pokemon/german/perfect-order/120', variantKey: 'holo' };

const quantity = async (page: Page, id: number) => {
  const { rows } = await (await page.request.get('/api/collection')).json();
  return rows.find((row: { id: number }) => row.id === id)?.quantity;
};

test('a card found by its name is added three times, and undo takes it back', async ({ open }) => {
  const page = await open('/suchen');
  await page.getByRole('searchbox').fill('silvarro 012');
  await page.getByRole('button', { name: 'Silvarro ex hinzufügen' }).first().click();

  const sheet = page.getByRole('dialog', { name: 'Hinzufügen' });
  await sheet.getByRole('button', { name: 'Eins mehr' }).click();
  await sheet.getByRole('button', { name: 'Eins mehr' }).click();
  await expect(sheet.getByRole('textbox', { name: 'Stückzahl' })).toHaveValue('3');
  await expect(sheet.getByText('13,50 €')).toBeVisible();
  await sheet.getByRole('button', { name: 'In die Sammlung' }).click();
  await expect(sheet).toBeHidden();

  await expect(page.getByText('3 × Silvarro ex hinzugefügt')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(page.getByText('3 × Silvarro ex hinzugefügt')).toBeHidden();
  await page.goto('/sammlung');
  await expect(page.getByText('Noch keine Karten')).toBeVisible();
});

test('adding the same card again counts it up instead of making a second line', async ({ open, person }) => {
  const { rows } = await person.add({ ...SILVARRO, quantity: 2 });
  const page = await open('/karte/pokemon/german/perfect-order/012');
  await page.getByRole('button', { name: 'In die Sammlung' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'In die Sammlung' }).click();
  await expect(page.getByText('1 × Silvarro ex hinzugefügt')).toBeVisible();
  expect(await quantity(page, rows[0]!.id)).toBe(3);
});

test('search and filter narrow the collection, and the sum follows', async ({ open, person }) => {
  await person.add({ ...SILVARRO, quantity: 2 });
  await person.add(ZYGARDE);
  const page = await open('/sammlung');
  await expect(page.getByText('259,00 €').first()).toBeVisible();

  await page.getByRole('searchbox').fill('zygarde');
  await expect(page.getByText('Silvarro ex')).toHaveCount(0);
  await expect(page.getByText('250,00 €').first()).toBeVisible();
  await page.getByRole('button', { name: 'Suche leeren' }).click();
  await expect(page.getByText('259,00 €').first()).toBeVisible();
});

test('an entry is opened, its number changed, and the back button leads to the list', async ({ open, person }) => {
  const { rows } = await person.add(ZYGARDE);
  const page = await open('/sammlung');
  await page.goto(`/sammlung/${rows[0]!.id}`);
  await page.getByRole('button', { name: 'Eins mehr' }).click();
  await expect.poll(() => quantity(page, rows[0]!.id)).toBe(2);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Sammlung' })).toBeVisible();
  await expect(page.getByText('500,00 €').first()).toBeVisible();
});
