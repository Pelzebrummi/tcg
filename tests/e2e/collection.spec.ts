import type { Locator, Page } from '@playwright/test';
import { expect, type Person, test } from './kartei.ts';

const SILVARRO = { printKey: 'pokemon/german/perfect-order/012', variantKey: 'holo' };
const ZYGARDE = { printKey: 'pokemon/german/perfect-order/120', variantKey: 'holo' };
const JOHNNY = { printKey: 'cyberpunk/MS01-WNC/beta/011', variantKey: 'foil' };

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

/** More of them than the window has room for, one piece each. */
const addMany = async (person: Person, count = 60) => {
  for (let at = 1; at <= count; at++) await person.add({ ...SILVARRO, location: `Fach ${at}` });
};
/** Has to come before the page is opened. */
const arrange = (page: Page, arrangement: object) =>
  page.addInitScript(`localStorage.setItem('kartei-collection', '${JSON.stringify(arrangement)}')`);

test('a double click on a row opens its page, whatever has come below the pointer in between', async ({
  open,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'Only the desktop shows details beside the table');
  await addMany(person);
  const page = await open('/sammlung');
  await page.getByRole('row').nth(3).click();
  const details = page.getByRole('complementary', { name: 'Einzelheiten' });
  // The second one is locked for a single piece.
  for (const name of ['Eins mehr', 'Eins weniger']) {
    const { x, y, width, height } = (await details.getByRole('button', { name }).boundingBox())!;
    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
    await page.mouse.dblclick(x + width / 2, y + height / 2, { delay: 80 });
    await expect(page).toHaveURL(/\/sammlung\/\d+$/);
    await page.goBack();
    await expect(details).toBeVisible();
  }
  const { rows } = await (await page.request.get('/api/collection')).json();
  expect(rows.filter((row: { quantity: number }) => row.quantity !== 1)).toEqual([]);
});

test('a table with many columns moves sideways by itself and does not make the page wider', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'Only the desktop has a table');
  // Its price is an estimate, and only screen readers hear the word for the mark beside it.
  await person.add({ printKey: 'pokemon/korean/nullifying-zero/012', variantKey: 'holo' });
  const columns = ['set', 'series', 'number', 'lang', 'rarity', 'variant', 'condition', 'location', 'price', 'value'];
  await arrange(page, { columns });
  await page.setViewportSize({ width: 1100, height: 800 });
  await open('/sammlung');
  await expect(page.getByRole('grid')).toBeVisible();
  expect(
    await page.evaluate(`document.querySelector('tbody').scrollWidth > document.querySelector('tbody').clientWidth`),
  ).toBe(true);
  expect(await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')).toBe(0);
});

/** Until the list knows that the page stands still. In a slow browser it hears of the last movement 150 ms later. */
const REST_MS = 500;
/** Scrolls with the wheel, as the list keeps its cards in place until someone does. */
const WHEEL = `dispatchEvent(new Event('wheel'))`;
const scrollTo = async (page: Page, top: number) => {
  await page.evaluate(`${WHEEL}; scrollTo(0, ${top})`);
  await page.waitForTimeout(REST_MS);
};
/** The first card one can see in the middle of a long collection. */
const cardInTheMiddle = async (page: Page, top = 1000) => {
  const cards = 'main a[href^="/sammlung/"]';
  await expect(page.locator(cards).first()).toBeVisible();
  await scrollTo(page, top);
  const address = () =>
    page.evaluate<string | undefined>(`[...document.querySelectorAll('${cards}')]
      .find((card) => card.getBoundingClientRect().top > 220)?.getAttribute('href')`);
  // A slow machine draws the lines there later.
  await expect.poll(address).toBeTruthy();
  return page.locator(`main a[href="${await address()}"]`);
};

test('a picture stays where it is while the details beside it come and go', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'Only the desktop shows details beside the pictures');
  await addMany(person);
  await arrange(page, { view: 'pictures' });
  await open('/sammlung');
  const picture = await cardInTheMiddle(page);
  const top = async () => (await picture.boundingBox())!.y;
  const before = await top();
  const details = page.getByRole('complementary', { name: 'Einzelheiten' });
  // Not with click(), which moves a card into the middle of the window first.
  await page.mouse.click((await picture.boundingBox())!.x + 50, before + 50);
  await expect(details).toBeVisible();
  await expect(picture).toBeInViewport();
  await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(3);
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await expect(picture).toBeInViewport();
  await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(3);
});

for (const view of ['list', 'pictures']) {
  test(`what one is looking at stays in sight when the window gets another width (${view})`, async ({
    open,
    page,
    person,
    isMobile,
  }) => {
    test.skip(isMobile, 'The window of a phone keeps its size');
    await addMany(person, 200);
    await arrange(page, { view });
    await open('/sammlung');
    const card = await cardInTheMiddle(page, 3500);
    const { y } = (await card.boundingBox())!;
    for (const width of [1200, 960, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(card).toBeInViewport();
    }
    // In the window it was in before it has its old place.
    await expect.poll(async () => Math.abs((await card.boundingBox())!.y - y)).toBeLessThan(1);
  });
}

for (const view of ['list', 'pictures']) {
  test(`cards from another device leave the ones in sight where they are (${view})`, async ({ open, page, person }) => {
    await addMany(person);
    await arrange(page, { view });
    await open('/sammlung');
    const card = await cardInTheMiddle(page);
    const before = await card.boundingBox();
    // Worth more than all others, so they come to stand above them: one or more whole lines, whatever the width.
    for (let at = 1; at <= 12; at++) await person.add({ ...ZYGARDE, location: `Fach ${at}` });
    // Coming back to the app loads the collection again, unless it was loaded a moment ago.
    await expect(async () => {
      await page.evaluate(`dispatchEvent(new Event('focus'))`);
      await expect(page.getByText('72 Karten', { exact: true }).first()).toBeAttached({ timeout: 700 });
    }).toPass();
    await expect.poll(async () => Math.abs((await card.boundingBox())!.y - before!.y)).toBeLessThan(1);
    expect(await page.evaluate('scrollY')).toBeGreaterThan(1000);
  });
}

test('ending the choice of cards leaves the page where one has scrolled to', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'Cards are ticked with a key only on the desktop');
  await addMany(person);
  await open('/sammlung');
  const { x, y, width, height } = (await (await cardInTheMiddle(page)).boundingBox())!;
  await page.keyboard.down('Control');
  // Beside the name, which is a link and would open in another tab.
  await page.mouse.click(x + width + 40, y + height / 2);
  await page.keyboard.up('Control');
  const bar = page.getByRole('button', { name: 'Auswahl beenden' });
  await expect(bar).toBeVisible();
  await scrollTo(page, 1500);
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  // The browser would have gone back to where the choice began.
  await page.waitForTimeout(300);
  expect(await page.evaluate('scrollY')).toBe(1500);
});

test('deleting cards leaves the others in place, also when the one with the details is far away', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'Only the desktop shows details beside the table');
  await addMany(person);
  await open('/sammlung');
  const rows = page.locator('main tbody tr[id]');
  await rows.first().click();
  await expect(page.getByRole('complementary', { name: 'Einzelheiten' })).toBeVisible();
  await rows.first().getByRole('checkbox').click();
  const card = await cardInTheMiddle(page);
  const before = (await card.boundingBox())!.y;
  await card.locator('xpath=ancestor::tr/following-sibling::tr[2]').getByRole('checkbox').click();
  await page.getByRole('region', { name: 'Auswahl' }).getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('58 Karten', { exact: true }).first()).toBeAttached();
  await page.waitForTimeout(300);
  expect(Math.abs((await card.boundingBox())!.y - before)).toBeLessThan(1);
});

test('deleting cards leaves the others in place, also together with the one that shows its details', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'Only the desktop shows details beside the table');
  await addMany(person);
  await open('/sammlung');
  const rows = page.locator('main tbody tr[id]');
  for (const at of [0, 1]) await rows.nth(at).getByRole('checkbox').click();
  const card = await cardInTheMiddle(page);
  const before = (await card.boundingBox())!;
  const next = card.locator('xpath=ancestor::tr/following-sibling::tr[1]');
  const { x, y, height } = (await next.boundingBox())!;
  await page.mouse.click(x + 400, y + height / 2);
  await expect(page.getByRole('complementary', { name: 'Einzelheiten' })).toBeVisible();
  await next.getByRole('checkbox').click();
  await page.getByRole('region', { name: 'Auswahl' }).getByRole('button', { name: 'Löschen' }).click();
  await expect(page.getByText('57 Karten', { exact: true }).first()).toBeAttached();
  await page.waitForTimeout(300);
  expect(Math.abs((await card.boundingBox())!.y - before.y)).toBeLessThan(1);
});

test('the arrow keys keep their card in sight, also if others arrive in the same moment', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'A phone has no arrow keys');
  await addMany(person);
  await open('/sammlung');
  await expect(page.getByRole('grid')).toBeVisible();
  for (let at = 1; at <= 30; at++) await page.keyboard.press('ArrowDown');
  for (let at = 1; at <= 12; at++) await person.add({ ...ZYGARDE, location: `Fach ${at}` });
  let letGo: (() => void) | null = null;
  await page.route('**/api/collection', async (route) => {
    await new Promise<void>((go) => {
      letGo = go;
    });
    await route.continue();
  });
  await expect(async () => {
    await page.evaluate(`dispatchEvent(new Event('focus'))`);
    expect(letGo).not.toBeNull();
  }).toPass();
  await page.keyboard.press('ArrowDown');
  letGo!();
  await expect(page.getByText('72 Karten', { exact: true }).first()).toBeAttached();
  await page.waitForTimeout(200);
  const active = await page.getByRole('grid').getAttribute('aria-activedescendant');
  await expect(page.locator(`[id="${active}"]`)).toBeInViewport();
});

for (const [view, top] of [
  ['list', 60],
  ['pictures', 120],
] as const) {
  test(`new cards are seen as long as the first one is, as ${view}`, async ({ open, page, person, isMobile }) => {
    test.skip(view === 'list' && !isMobile, 'The desktop shows a table instead');
    await addMany(person);
    await arrange(page, { view, sort: { field: 'value', dir: 'desc' }, groupBy: null });
    await open('/sammlung');
    await expect(page.getByText('60 Karten', { exact: true }).first()).toBeAttached();
    // The large title has gone, but more than half of the first card is still below the filters.
    await scrollTo(page, top);
    for (let at = 1; at <= 12; at++) await person.add({ ...ZYGARDE, location: `Fach ${at}` });
    await expect(async () => {
      await page.evaluate(`dispatchEvent(new Event('focus'))`);
      await expect(page.getByText('72 Karten', { exact: true }).first()).toBeAttached({ timeout: 700 });
    }).toPass();
    await page.waitForTimeout(300);
    expect(await page.evaluate('scrollY')).toBe(top);
  });
}

test('back from a card one sees the same ones as before, also if others have arrived', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  await addMany(person);
  await open('/sammlung');
  const card = await cardInTheMiddle(page);
  const { x, y } = (await card.boundingBox())!;
  if (isMobile) await page.mouse.click(x + 40, y + 20);
  else await page.mouse.dblclick(x + 10, y + 5);
  await page.waitForURL(/sammlung\/\d+$/);
  for (let at = 1; at <= 12; at++) await person.add({ ...ZYGARDE, location: `Fach ${at}` });
  await expect(async () => {
    const [answer] = await Promise.all([
      page.waitForResponse(/api\/collection$/, { timeout: 700 }),
      page.evaluate(`dispatchEvent(new Event('focus'))`),
    ]);
    expect(answer.status()).toBe(200);
  }).toPass();
  await page.goBack();
  await expect(page.getByText('72 Karten', { exact: true }).first()).toBeAttached();
  await page.waitForTimeout(300);
  expect(Math.abs((await card.boundingBox())!.y - y)).toBeLessThan(1);
});

test('after a reload one sees the same cards, however high the lines above them are', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(!isMobile, 'All rows of the table have the same height');
  await addHighOnes(person, 60);
  await arrange(page, { groupBy: null });
  await open('/sammlung');
  // Whoever reads has every line on screen on the way.
  for (let top = 500; top < 3000; top += 500) await cardInTheMiddle(page, top);
  const card = await cardInTheMiddle(page, 3000);
  const { y } = (await card.boundingBox())!;
  // iOS does this whenever it has thrown the app out of memory.
  await page.reload();
  await expect(card).toBeAttached();
  await page.waitForTimeout(500);
  expect(Math.abs((await card.boundingBox())!.y - y)).toBeLessThan(1);
});

/** Moves the page a little, so that a line begins there, and tells which one. */
const beginLineAt = async (page: Page, top: number) => {
  const index = await page.evaluate<string>(`[...document.querySelectorAll('main li[data-index]')]
    .find((line) => line.getBoundingClientRect().top > 220).dataset.index`);
  const line = page.locator(`main li[data-index="${index}"]`);
  // Lines that are measured in the same moment take the page back.
  await expect(async () => {
    const { y } = (await line.boundingBox())!;
    if (Math.abs(y - top) >= 1) await page.evaluate(`${WHEEL}; scrollBy(0, ${y - top})`);
    await page.waitForTimeout(REST_MS);
    expect(Math.abs((await line.boundingBox())!.y - top)).toBeLessThan(1);
  }).toPass();
  return index;
};

const UPRIGHT = { width: 402, height: 812 };
const SIDEWAYS = { width: 874, height: 402 };
test('the pictures one looks at stay in sight when the phone is turned', async ({ open, page, person, isMobile }) => {
  test.skip(!isMobile, 'Nobody turns a desktop');
  await addMany(person);
  await arrange(page, { view: 'pictures', groupBy: null });
  await page.setViewportSize(SIDEWAYS);
  await open('/sammlung');
  await cardInTheMiddle(page, 800);
  // The filters cover only its upper edge, and hardly anything is to be seen of the next line.
  const line = page.locator(`main li[data-index="${await beginLineAt(page, 150)}"]`);
  const card = page.locator(`main a[href="${await line.getByRole('link').first().getAttribute('href')}"]`);
  // There is none while another list takes the place of this one.
  const top = async () => (await card.boundingBox())?.y ?? Number.NaN;
  // However often one does it, and even though the card is the first one of a line only sideways.
  for (const size of [UPRIGHT, SIDEWAYS, UPRIGHT]) {
    await page.setViewportSize(size);
    await expect.poll(async () => Math.abs((await top()) - 162)).toBeLessThan(2);
    await page.waitForTimeout(500);
    expect(Math.abs((await top()) - 162)).toBeLessThan(2);
  }
});

test('the End key leads to the last card, whatever the server answers on the way', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'A phone has no such key');
  await addMany(person);
  await arrange(page, { groupBy: null });
  await open('/sammlung');
  await page.locator('main tbody tr').nth(15).click();
  let answer = () => {};
  const asked = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route('**/api/entries/remove', async (route) => {
    await asked;
    await route.continue();
  });
  await page.keyboard.press('Delete');
  await expect(page.getByText('59 Karten', { exact: true }).first()).toBeVisible();
  await page.waitForTimeout(200);
  const rest = () => page.evaluate<number>('document.documentElement.scrollHeight - innerHeight - scrollY');
  const all = await rest();
  await page.keyboard.press('End');
  // The page glides, and the active card is still in sight.
  await expect.poll(rest, { intervals: [5] }).toBeLessThan(all);
  answer();
  await expect.poll(rest).toBeLessThan(2);
});

test('the keys for the end and the start lead there, also past pictures that turn out higher than expected', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'A phone has no such keys');
  await addMany(person);
  // Worth less than those, so they come last. Below their pictures it also says that the price is an estimate.
  const estimated = { printKey: 'pokemon/korean/nullifying-zero/012', variantKey: 'holo' };
  for (let at = 1; at <= 60; at++) await person.add({ ...estimated, location: `Fach ${at}` });
  await arrange(page, { view: 'pictures', groupBy: null });
  await page.setViewportSize({ width: 1440, height: 500 });
  await open('/sammlung');
  await expect(page.locator('main a[href^="/sammlung/"]').first()).toBeVisible();
  for (const [key, rest] of [
    ['End', 'document.documentElement.scrollHeight - innerHeight - scrollY'],
    ['Home', 'scrollY'],
  ] as const) {
    await page.keyboard.press(key);
    await expect.poll(() => page.evaluate(rest), { timeout: 4000 }).toBeLessThan(1);
    await page.waitForTimeout(400);
    expect(await page.evaluate(rest)).toBeLessThan(1);
  }
});

/** With a finger. While it is on the glass and shortly after, a list on an iPhone moves the page in another way. */
const tap = async (page: Page, target: Locator) => {
  const { x, y, width, height } = (await target.boundingBox())!;
  await page.touchscreen.tap(x + Math.min(width / 2, 120), y + height / 2);
};
const beginChoosing = async (page: Page) => {
  await tap(page, page.getByRole('button', { name: /^Nach / }));
  const entry = page.getByRole('button', { name: 'Mehrere auswählen' });
  await expect(entry).toBeVisible();
  // The sheet comes up from below.
  await page.waitForTimeout(500);
  await tap(page, entry);
};

/** Safari does the same while the phone has a lot to do: it tells late that lines have got another height or the page another place. */
const tellLate = (page: Page) =>
  page.addInitScript(`{
    const late = (tell) => function (...news) { setTimeout(() => tell.apply(this, news), 150); };
    const { ResizeObserver } = window;
    window.ResizeObserver = class extends ResizeObserver { constructor(tell) { super(late(tell)); } };
    const { addEventListener } = window;
    window.addEventListener = (type, tell, options) =>
      addEventListener.call(window, type, type === 'scroll' ? late(tell) : tell, options);
  }`);

for (const speed of ['', ' in a slow browser']) {
  test(`choosing cards begins and ends without moving the first one in sight${speed}`, async ({
    open,
    page,
    person,
    isMobile,
  }) => {
    test.skip(!isMobile, 'Only on the phone the ticks take room from the words');
    if (speed) await tellLate(page);
    await addHighOnes(person, 30);
    await arrange(page, { groupBy: null });
    await open('/sammlung');
    await cardInTheMiddle(page);
    // The filters cover half of the one above it. While one chooses, the cards are no links.
    const first = await beginLineAt(page, 210);
    const place = async () => (await page.locator(`main li[data-index="${first}"]`).boundingBox())!;
    const before = await place();
    await beginChoosing(page);
    const done = page.getByRole('button', { name: 'Fertig' });
    await expect(done).toBeVisible();
    await page.waitForTimeout(300);
    const during = await place();
    expect(during.height).toBeGreaterThan(before.height + 10);
    expect(Math.abs(during.y - before.y)).toBeLessThan(2);
    await tap(page, done);
    await expect(done).toBeHidden();
    await page.waitForTimeout(300);
    expect(Math.abs((await place()).y - before.y)).toBeLessThan(2);
  });

  test(`chosen cards are deleted without moving the others${speed}`, async ({ open, page, person, isMobile }) => {
    test.skip(!isMobile, 'Only on the phone the ticks take room from the words');
    if (speed) await tellLate(page);
    await addHighOnes(person, 30);
    await arrange(page, { groupBy: null });
    await open('/sammlung');
    await cardInTheMiddle(page);
    await beginChoosing(page);
    await expect(page.getByRole('button', { name: 'Fertig' })).toBeVisible();
    await page.waitForTimeout(300);
    await beginLineAt(page, 160);
    const [gone, stays, alsoGone] = await page.evaluate<string[]>(`[...document.querySelectorAll('main li[data-index]')]
    .filter((line) => line.getBoundingClientRect().top > 155)
    .map((line) => line.textContent.match(/passt (\\d+)/)[1])`);
    const name = (number: string) => page.getByText(`${LONG_NAME} ${number}`, { exact: true });
    const before = (await name(stays!).boundingBox())!.y;
    for (const number of [gone!, alsoGone!]) await tap(page, name(number));
    await tap(page, page.getByRole('button', { name: 'Löschen' }));
    await expect(page.getByText('28 Karten', { exact: true }).first()).toBeAttached();
    await page.waitForTimeout(400);
    expect(Math.abs((await name(stays!).boundingBox())!.y - before)).toBeLessThan(2);
  });
}

test('another order begins at its first card, also in pictures after coming back from a card', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  for (let at = 1; at <= 30; at++) await person.add({ ...SILVARRO, location: `Fach ${at}` });
  // Their names come before the others, their values after them.
  for (let at = 1; at <= 60; at++) {
    const manual = { game: 'pokemon', name: `Alte Karte ${at}`, setName: 'Von Hand', number: `${at}`, rarity: null };
    await person.add({ manual, condition: 'NM', lang: 'de', ownPrice: 100 });
  }
  await arrange(page, { groupBy: null });
  await open('/sammlung');
  // Only so far that some of the lines that are drawn there belong to the first screen.
  const card = await cardInTheMiddle(page, 900);
  const { x, y } = (await card.boundingBox())!;
  if (isMobile) await page.mouse.click(x + 40, y + 20);
  else await page.mouse.dblclick(x + 10, y + 5);
  await page.waitForURL(/sammlung\/\d+$/);
  await page.goBack();
  await expect(card).toBeInViewport();
  await page.getByRole('button', { name: /^Nach / }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Sortieren nach').selectOption({ label: 'Name' });
  await expect.poll(() => page.evaluate('scrollY')).toBe(0);
  await page.waitForTimeout(300);
  await sheet.getByText('Bilder', { exact: true }).click();
  // Only pictures stand next to each other.
  const inFirstLine = page.locator('main li[data-index]').first().locator('a[href^="/sammlung/"]');
  await expect(inFirstLine.nth(1)).toBeAttached();
  await page.waitForTimeout(300);
  expect(await page.evaluate('scrollY')).toBe(0);
});

test('another order begins at its first card, also after its sheet is closed', async ({ open, page, person }) => {
  await addMany(person);
  await open('/sammlung');
  await cardInTheMiddle(page);
  await page.getByRole('button', { name: /^Nach / }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Sortieren nach').selectOption({ label: 'Name' });
  // The list follows a moment later. Only then would the browser go back to the old place with the sheet.
  await expect.poll(() => page.evaluate('scrollY')).toBeLessThan(250);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.waitForTimeout(300);
  expect(await page.evaluate('scrollY')).toBeLessThan(250);
});

test('whoever scrolls on after a sheet stays where the wheel leads', async ({ open, page, person, isMobile }) => {
  test.skip(isMobile, 'Only the desktop has a wheel');
  await addMany(person);
  await open('/sammlung');
  await cardInTheMiddle(page);
  // An open sheet takes the scroll bar away, and the page gets wider.
  await page.getByRole('button', { name: /^Nach / }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.mouse.move(600, 600);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(500);
  expect(await page.evaluate('scrollY')).toBe(1200);
});

test('a second click on a head turns the order around, however far one has scrolled', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'Only the desktop shows a table');
  await addMany(person);
  await person.add(ZYGARDE);
  await open('/sammlung');
  const head = page.getByRole('columnheader', { name: /^Name/ });
  await expect(head).toBeVisible();
  await page.evaluate('scrollTo(0, 800)');
  await page.waitForTimeout(300);
  const { x, y } = (await head.boundingBox())!;
  const firstCard = page.locator('main tbody tr[id]').first();
  for (const [order, first] of [
    ['ascending', 'Mega-Zygarde'],
    ['descending', 'Silvarro'],
  ] as const) {
    await page.mouse.click(x + 20, y + 15);
    await expect(head).toHaveAttribute('aria-sort', order);
    // The cards follow a moment later.
    await expect.poll(() => firstCard.innerText(), { intervals: [20] }).toContain(first);
    // The head stays there, even if the pointer leaves it right after that.
    await page.mouse.move(x + 20, y + 300);
    await page.waitForTimeout(500);
    expect((await head.boundingBox())!.y).toBe(y);
  }
  // The order begins at its first card.
  await expect(firstCard).toBeInViewport();
});

test('a table pushed sideways stays there when cards arrive', async ({ open, page, person, isMobile }) => {
  test.skip(isMobile, 'Only the desktop shows a table');
  // The table looks whether shorter texts would make it fit. For a moment it is narrower then.
  const add = (at: number) =>
    person.add({ ...SILVARRO, location: `Ordner mit den seltenen Karten, ganz hinten, Seite ${at}` });
  await add(1);
  await page.setViewportSize({ width: 1024, height: 800 });
  await arrange(page, { columns: ['set', 'number', 'lang', 'condition', 'variant', 'rarity', 'location', 'value'] });
  await open('/sammlung');
  await expect(page.locator('main tbody')).toBeVisible();
  const pushedBy = () => page.evaluate(`document.querySelector('main tbody').scrollLeft`);
  await page.evaluate(`document.querySelector('main tbody').scrollTo(9999, 0)`);
  await page.waitForTimeout(300);
  const before = await pushedBy();
  expect(before).toBeGreaterThan(100);
  await add(2);
  await expect(async () => {
    await page.evaluate(`dispatchEvent(new Event('focus'))`);
    await expect(page.getByText('2 Karten', { exact: true }).first()).toBeAttached({ timeout: 700 });
  }).toPass();
  await page.waitForTimeout(300);
  expect(await pushedBy()).toBe(before);
});

const LONG_NAME = 'Selten gewordene Karte mit einem Namen, der in keine einzelne Zeile passt';
/** On a phone they take more lines than the list expects of a card it has not drawn yet. */
const addHighOnes = async (person: Person, count: number) => {
  for (let at = 1; at <= count; at++) {
    const manual = { game: 'pokemon', name: `${LONG_NAME} ${at}`, setName: 'Von Hand', number: `${at}`, rarity: null };
    await person.add({ manual, condition: 'NM', lang: 'de', ownPrice: 1000 });
  }
};
/** Plays an iPhone with iOS 27: a page that glides on after a flick only stops when for a moment it cannot be scrolled. */
const flick = (page: Page, { by, during = '', after = '' }: { by: number; during?: string; after?: string }) =>
  page.evaluate(`(async () => {
    const { supports } = CSS;
    CSS.supports = (...rule) => rule[0] === 'overflow-anchor: auto' || supports.apply(CSS, rule);
    const touch = (type) => document.body.dispatchEvent(new Event(type, { bubbles: true }));
    touch('touchstart');
    let top = scrollY;
    for (let picture = 1; picture <= 40 && document.documentElement.style.overflowY !== 'hidden'; picture++) {
      await new Promise(requestAnimationFrame);
      const end = document.documentElement.scrollHeight - innerHeight;
      top = Math.min(top + ${by}, end);
      scrollTo(0, top);
      if (picture === 10) touch('touchend');
      if (picture === 15) { ${during} }
      if (top === end) break;
    }
    ${after}
  })()`);

test('a group folded right after a flick leaves its divider where it is', async ({ open, page, person, isMobile }) => {
  test.skip(!isMobile, 'Only a phone glides on');
  await addMany(person);
  // Worth more, so their group is the first one.
  await addHighOnes(person, 60);
  await arrange(page, { view: 'list', groupBy: 'set' });
  await open('/sammlung');
  await cardInTheMiddle(page, 4000);
  const divider = page.locator('main').getByRole('button', { name: /^Von Hand/ });
  const before = await divider.boundingBox();
  await flick(page, { by: -30, after: `document.querySelector('main section button[aria-expanded]').click()` });
  await expect(divider).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(300);
  expect(Math.abs((await divider.boundingBox())!.y - before!.y)).toBeLessThan(4);
});

test('what a search finds begins at its first card while the page still glides', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(!isMobile, 'Only a phone glides on');
  await addMany(person);
  await addHighOnes(person, 15);
  await arrange(page, { view: 'list', groupBy: null });
  await open('/sammlung');
  const name = page.getByText(`${LONG_NAME} 1`, { exact: true }).first();
  await expect(name).toBeVisible();
  await page.evaluate('scrollTo(0, 2500)');
  await page.waitForTimeout(300);
  // The page is told what someone has typed, because no other command gets through while it glides.
  await flick(page, {
    by: 25,
    during: `
      const search = document.querySelector('input[type=search]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'Selten gewordene');
      search.dispatchEvent(new Event('input', { bubbles: true }));`,
  });
  await expect(name).toBeInViewport();
  await page.waitForTimeout(300);
  await expect(name).toBeInViewport();
});

test('what a search finds begins at its first card, however far one has scrolled', async ({ open, page, person }) => {
  await addMany(person);
  await addHighOnes(person, 15);
  await open('/sammlung');
  await expect(page.locator('main a[href^="/sammlung/"]').first()).toBeVisible();
  // Further than the hits reach.
  await page.evaluate('scrollTo(0, 3000)');
  await page.waitForTimeout(300);
  await page.getByRole('searchbox').fill('selten');
  await expect(page.getByText('15 Karten', { exact: true }).first()).toBeAttached();
  await page.waitForTimeout(300);
  expect(await page.evaluate('scrollY')).toBeLessThan(250);
  await expect(page.getByText(`${LONG_NAME} 1`, { exact: true }).first()).toBeInViewport();
});

test('what a search finds begins at its first card, even when the details beside the pictures go with it', async ({
  open,
  page,
  person,
  isMobile,
}) => {
  test.skip(isMobile, 'Only the desktop shows details beside the pictures');
  await addMany(person);
  // Worth more, so they are the first ones.
  for (let at = 1; at <= 40; at++) await person.add({ ...JOHNNY, location: `Fach ${at}` });
  await arrange(page, { view: 'pictures' });
  await open('/sammlung');
  const { x, y } = (await (await cardInTheMiddle(page, 2500)).boundingBox())!;
  await page.mouse.click(x + 50, y + 50);
  const details = page.getByRole('complementary', { name: 'Einzelheiten' });
  await expect(details.getByText('Silvarro ex').first()).toBeVisible();
  await page.waitForTimeout(300);
  await page.getByRole('searchbox').fill('silverhand');
  await expect(details).toBeHidden();
  await page.waitForTimeout(300);
  expect(await page.evaluate('scrollY')).toBeLessThan(50);
});

test('a group that is folded by its held divider leaves the divider where it is', async ({ open, page, person }) => {
  await addMany(person);
  // Worth more, so their group is the first one.
  for (let at = 1; at <= 40; at++) await person.add({ ...JOHNNY, location: `Fach ${at}` });
  await arrange(page, { view: 'pictures', groupBy: 'set' });
  await open('/sammlung');
  await cardInTheMiddle(page);
  const divider = page.locator('main').getByRole('button', { name: /^Welcome to Night City/ });
  const before = await divider.boundingBox();
  expect(before!.y).toBeLessThan(220);
  await divider.click();
  await expect(divider).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(300);
  expect(Math.abs((await divider.boundingBox())!.y - before!.y)).toBeLessThanOrEqual(1);
});

test('the details beside the table can be closed in a high window', async ({ open, page, person, isMobile }) => {
  test.skip(isMobile, 'Only the desktop shows details beside the table');
  await person.add(SILVARRO);
  await page.setViewportSize({ width: 1440, height: 1300 });
  await open('/sammlung');
  await page.getByRole('row', { name: /Silvarro ex/ }).click();
  const details = page.getByRole('complementary', { name: 'Einzelheiten' });
  await details.getByRole('button', { name: 'Schließen' }).click({ timeout: 3000 });
  await expect(details).toBeHidden();
});
