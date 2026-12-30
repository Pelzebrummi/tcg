import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, type Person, test } from './kartei.ts';

const cards = async (person: Person) => {
  await person.add({ printKey: 'pokemon/german/perfect-order/012', variantKey: 'holo', quantity: 2, note: '=1+1' });
  await person.add({ printKey: 'pokemon/german/perfect-order/120', variantKey: 'holo', paid: 20000 });
  await person.add({ printKey: 'cyberpunk/MS01-WNC/retail/011', variantKey: 'foil' });
  await person.add({ printKey: 'pokemon/german/perfect-order/086', variantKey: 'non-holo' });
};

/** The buttons of the desktop, or the way through the menu on the phone. */
const save = async (page: Page, format: 'PDF' | 'CSV', isMobile: boolean) => {
  const file = page.waitForEvent('download', { timeout: 40_000 });
  if (isMobile) {
    await page.getByRole('button', { name: 'Speichern und teilen' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: `Als ${format}` })
      .click();
    await page.getByRole('button', { name: 'Herunterladen' }).click({ timeout: 30_000 });
  } else await page.getByRole('button', { name: `Als ${format}` }).click();
  const download = await file;
  return { name: download.suggestedFilename(), content: await readFile(await download.path()) };
};

test('a report leads from the whole value down to a single card', async ({ open, person }) => {
  await cards(person);
  const page = await open('/auswertung');
  await page.getByRole('link', { name: /^Wert nach Set/ }).click();
  await expect(page.getByRole('heading', { name: 'Wert nach Set' })).toBeVisible();
  await expect(page.getByText('271,00 €').first()).toBeVisible();
  await expect(page.getByText('1 ohne Preis').first()).toBeVisible();

  await page.getByText('Optimale Ordnung').first().click();
  await expect(page.getByRole('heading', { name: 'Optimale Ordnung' })).toBeVisible();
  await expect(page.getByText('259,00 €').first()).toBeVisible();
  await expect(page.getByText('Johnny Silverhand')).toHaveCount(0);
  await page.getByText('Mega-Zygarde ex').first().click();
  await expect(page.getByRole('heading', { name: 'Mega-Zygarde ex' })).toBeVisible();

  await page.goBack();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Wert nach Set' })).toBeVisible();
});

test('a report with many columns moves sideways by itself and does not make the page wider', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'Only the desktop has a table');
  // Its price is an estimate, and only screen readers hear the word for the mark beside it.
  await person.add({ printKey: 'pokemon/korean/nullifying-zero/012', variantKey: 'holo' });
  await page.setViewportSize({ width: 1024, height: 700 });
  await open('/auswertung');
  await page.getByRole('link', { name: /^Wertvollste Karten/ }).click();
  await expect(page.getByRole('table')).toBeVisible();
  expect(
    await page.evaluate(`document.querySelector('tbody').scrollWidth > document.querySelector('tbody').clientWidth`),
  ).toBe(true);
  expect(await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')).toBe(0);
});

test('a report is saved as a table for Excel and as a document to print', async ({ open, person, isMobile }) => {
  await cards(person);
  const page = await open('/auswertung');
  await page.getByRole('link', { name: /^Wert nach Set/ }).click();
  await expect(page.getByText('271,00 €').first()).toBeVisible();

  const table = await save(page, 'CSV', isMobile);
  expect(table.name).toBe('Kartei Wert nach Set 2026-12-29.csv');
  const lines = table.content.toString().replace('\ufeff', '').trimEnd().split('\r\n');
  expect(lines).toHaveLength(5);
  expect(lines[0]).toMatch(/^Gruppe: Set;Name;/);
  expect(lines.find((line) => line.includes('Silvarro ex'))).toContain('4,50');
  // A missing price stays empty instead of becoming zero.
  expect(lines.find((line) => line.includes('Basis-Pflanzen-Energie'))).not.toContain('0,00');

  const paper = await save(page, 'PDF', isMobile);
  expect(paper.name).toBe('Kartei Wert nach Set 2026-12-29.pdf');
  expect(paper.content.subarray(0, 5).toString()).toBe('%PDF-');
});

test('an own report keeps its name and its filters and is there again after a restart', async ({ open, person }) => {
  await cards(person);
  const page = await open('/auswertung');
  await page.getByRole('link', { name: /^Karten ab 50 €/ }).click();
  await expect(page.getByText('250,00 €').first()).toBeVisible();
  const more = page.getByRole('button', { name: 'Speichern und teilen' });
  if (await more.isVisible()) await more.click();
  await page.getByRole('button', { name: /^Speichern/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Speichern' });
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Für die Versicherung');
  await sheet.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('„Für die Versicherung“ gespeichert')).toBeVisible();

  await page.goto('/auswertung');
  await page.getByRole('link', { name: /^Für die Versicherung/ }).click();
  await expect(page.getByRole('heading', { name: 'Für die Versicherung' })).toBeVisible();
  await expect(page.getByText('Mega-Zygarde ex').first()).toBeVisible();
  await expect(page.getByText('Silvarro ex')).toHaveCount(0);
});
