import { setTimeout as sleep } from 'node:timers/promises';
import { CONDITIONS } from '#shared/conditions.ts';
import { expect, test } from './kartei.ts';

// With a service worker WebKit does not let a test hold back an answer of the server.
test.use({ serviceWorkers: 'block' });

const ZYGARDE = { printKey: 'pokemon/german/perfect-order/120', variantKey: 'holo' };

test('what gets the focus by a key is in view, however long the sheet', async ({ open, person }) => {
  for (const condition of CONDITIONS) await person.add({ ...ZYGARDE, condition });
  const page = await open('/auswertung');
  await page.getByRole('link', { name: /^Wert nach Set/ }).click();
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 400 });
  await page.getByRole('button', { name: 'Zustand' }).click();
  const sheet = page.getByRole('dialog', { name: 'Zustand' });
  await sheet.getByRole('button', { name: /zeigen$/ }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(sheet.getByRole('checkbox', { name: 'Poor' })).toBeFocused();
  await expect(sheet.getByText('Poor')).toBeInViewport({ ratio: 1 });
  // From the head of the sheet one key leads to its beginning, which has scrolled away.
  await sheet.getByRole('button', { name: 'Schließen' }).focus();
  await page.keyboard.press('Tab');
  await expect(sheet.getByRole('radio', { name: 'Nur diese' })).toBeFocused();
  await expect(sheet.getByText('Nur diese')).toBeInViewport({ ratio: 1 });
});

test('no screen is seen before its styles, also while those of the others are on their way', async ({
  page,
  person,
}) => {
  await page.context().clearCookies();
  await page.goto('/');
  await page.getByLabel('Name').fill(person.name);
  await page.getByLabel('Passwort').fill(person.password);
  // Longer than the app waits with the other screens.
  await page.route('**/*.css', async (route) => {
    await sleep(1000);
    await route.continue();
  });
  await page.evaluate(`
    const seen = (window.seenAt = new Set());
    const look = () => {
      const title = document.querySelector('[data-screen-title]');
      if (title) seen.add(Math.round(title.getBoundingClientRect().left));
      requestAnimationFrame(look);
    };
    look();
  `);
  const lastScreen = page.waitForResponse(/SourcesScreen/);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await lastScreen;
  await page.waitForLoadState('networkidle');
  const title = await page.getByRole('heading', { level: 1, name: 'Übersicht' }).boundingBox();
  expect(await page.evaluate('[...seenAt]')).toEqual([Math.round(title!.x)]);
});

test('with reduced motion nothing repeats without end', async ({ open, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // The server takes its time.
  await page.route('**/api/entries', () => {});
  await open('/karte/pokemon/german/perfect-order/120');
  await page.getByRole('button', { name: 'In die Sammlung' }).first().click();
  const button = page.getByRole('dialog').getByRole('button', { name: 'In die Sammlung' });
  await button.click();
  await expect(button).toBeDisabled();
  expect(await page.evaluate(`document.getAnimations().filter((one) => one.playState === 'running').length`)).toBe(0);
});

test('with the largest letters of iOS no screen is wider than the phone', async ({ open, person, isMobile }) => {
  test.skip(!isMobile, 'Only the phone takes over the text size of the device');
  await person.add({ ...ZYGARDE, quantity: 12 });
  const { rows } = await person.add({
    // Words longer than a line.
    manual: {
      game: 'pokemon',
      name: 'Regionalmeisterschaft',
      setName: 'Weltmeisterschaftspromos',
      number: null,
      rarity: null,
    },
  });
  const page = await open('/');
  for (const [path, text] of [
    ['/', '3.000,00 €'],
    ['/sammlung', 'Mega-Zygarde ex'],
    ['/karte/pokemon/german/perfect-order/120', 'In die Sammlung'],
    [`/sammlung/${rows[0]!.id}`, 'Weltmeisterschaftspromos'],
    ['/suchen', 'Alle Sprachen'],
    ['/sets', 'Optimale Ordnung'],
    ['/mehr/einstellungen', 'Serienmodus'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible();
    const tooWide = await page.locator('html').evaluate((root) => {
      root.style.fontSize = '53px';
      return root.scrollWidth - root.clientWidth;
    });
    expect(tooWide, path).toBe(0);
  }
});

/**
 * The colour of the bar that iOS 27 finds at the upper edge. Without one it blurs the title. As WebKit does it: from what
 * lies four pixels below the edge, also when it lets touches through, up to a bar that stays there while scrolling. On
 * the way the first colour counts, but not that of something transparent. Pseudo-elements have none, WebKit takes the
 * element they belong to.
 */
const COLOUR_AT_THE_TOP = `(() => {
  const everything = new CSSStyleSheet();
  everything.replaceSync('* { pointer-events: auto !important }');
  document.adoptedStyleSheets = [everything];
  let one = document.elementFromPoint(innerWidth / 2, 4);
  document.adoptedStyleSheets = [];
  let colour = 'no colour';
  for (; one; one = one.parentElement) {
    const { position, backgroundColor, opacity } = getComputedStyle(one);
    const isWide = one.offsetWidth >= 0.9 * innerWidth;
    const counts = isWide && one.offsetHeight > 10 && opacity >= 0.1;
    if (colour === 'no colour' && counts && backgroundColor.startsWith('rgb(')) colour = backgroundColor;
    if (position === 'fixed' || position === 'sticky') return isWide ? colour : 'no bar';
  }
  return 'no bar';
})()`;

test('at the upper edge there is a bar in the colour of the page', async ({ open, person, page, isMobile }) => {
  test.skip(!isMobile, 'Only as an app on the iPhone the page begins at the edge of the screen');
  await person.add({ ...ZYGARDE, quantity: 12 });
  await open('/');
  for (const [path, text] of [
    ['/', '3.000,00 €'],
    ['/sammlung', 'Mega-Zygarde ex'],
    ['/auswertung', 'Wert nach Set'],
    ['/mehr', 'Abmelden'],
    ['/suchen', 'Alle Sprachen'],
    ['/karte/pokemon/german/perfect-order/120', 'In die Sammlung'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible();
    const colour = await page.evaluate('getComputedStyle(document.body).backgroundColor');
    expect(await page.evaluate(COLOUR_AT_THE_TOP), path).toBe(colour);
    await page.evaluate('scrollTo(0, 200)');
    expect(await page.evaluate(COLOUR_AT_THE_TOP), `${path} scrolled`).toBe(colour);
  }
  await page.goto('/scannen');
  await expect(page.getByText('Einzeln')).toBeVisible();
  expect(await page.evaluate(COLOUR_AT_THE_TOP)).toMatch(/^rgb\(/);
});

test('the picture of the camera is sharp up to the upper edge', async ({ open, page, isMobile }) => {
  test.skip(isMobile, 'This WebKit has no camera, not even a made-up one');
  await page.setViewportSize({ width: 402, height: 812 });
  await page.addInitScript(`navigator.mediaDevices.getUserMedia = async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: 1920 });
    canvas.getContext('2d').fillRect(0, 0, 1080, 1920);
    return canvas.captureStream();
  }`);
  await open('/scannen');
  await page.getByRole('button', { name: 'Kamera starten' }).click();
  await expect(page.getByRole('button', { name: 'Foto aufnehmen' })).toBeEnabled();
  await expect.poll(() => page.evaluate(COLOUR_AT_THE_TOP)).toMatch(/^rgb\(/);
  // The colour is only for iOS and paints nothing.
  const edge = await page.evaluate(`(() => {
    const one = document.elementFromPoint(201, 4);
    return [getComputedStyle(one).backgroundClip, one.textContent];
  })()`);
  expect(edge).toEqual(['text', '']);
});

test('on the phone held sideways the field one types into is in view above the keyboard', async ({
  open,
  person,
  isMobile,
}) => {
  test.skip(!isMobile, 'The keyboard of the desktop covers nothing');
  const { rows } = await person.add(ZYGARDE);
  const page = await open(`/sammlung/${rows[0]!.id}`);
  await page.setViewportSize({ width: 874, height: 402 });
  await page.getByRole('button', { name: 'Bearbeiten' }).click();
  const field = page.getByRole('dialog').getByRole('textbox', { name: 'Stückzahl' });
  await field.click();
  // So much the keyboard leaves. A second tap has to reach the field, so nothing may lie above it.
  await page.setViewportSize({ width: 874, height: 193 });
  await field.click();
  await expect(field).toBeInViewport({ ratio: 1 });
});

test('at every usual text size the value of a group is whole below the filters', async ({ open, person, isMobile }) => {
  test.skip(!isMobile, 'Only the phone takes over the text size of the device');
  await person.add({ ...ZYGARDE, quantity: 12 });
  const page = await open('/sammlung');
  const head = page.getByRole('button', { name: /Optimale Ordnung.*3.000,00/ });
  for (const size of [17, 19, 21, 23]) {
    await page.evaluate(`document.documentElement.style.fontSize = '${size}px'`);
    const highest = await head.evaluate((button) => {
      const top = (one: { getBoundingClientRect(): { top: number } }) => one.getBoundingClientRect().top;
      return Math.min(...[...button.querySelectorAll('*')].map(top)) - top(button);
    });
    expect(highest, `${size}px`).toBeGreaterThanOrEqual(0);
  }
});

test('on the smallest phone the card in the viewfinder has room for its words', async ({ open, page, isMobile }) => {
  test.skip(!isMobile, 'The viewfinder is only on the phone');
  await page.setViewportSize({ width: 320, height: 568 });
  // The owner thinks for a moment and says no.
  await page.addInitScript(`Object.defineProperty(navigator, 'mediaDevices', { value: {
    getUserMedia: () => new Promise((_, no) => setTimeout(() => no(new DOMException('', 'NotAllowedError')), 200)),
  } })`);
  await open('/scannen');
  await page.getByRole('button', { name: 'Kamera starten' }).click();
  const again = page.getByRole('button', { name: 'Erneut versuchen' });
  for (const size of [17, 23]) {
    await page.evaluate(`document.documentElement.style.fontSize = '${size}px'`);
    await expect(again).toBeInViewport({ ratio: 1 });
  }
});

test('on the phone held sideways the way out of a long sheet stays in view', async ({ open, person, isMobile }) => {
  test.skip(!isMobile, 'The desktop has room for the whole sheet');
  const { rows } = await person.add({ ...ZYGARDE, location: 'Ordner 1' });
  const page = await open(`/sammlung/${rows[0]!.id}`);
  await page.setViewportSize({ width: 874, height: 402 });
  await page.getByRole('button', { name: 'Bearbeiten' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Lagerort').scrollIntoViewIfNeeded();
  await sheet.evaluate((popup) => popup.scrollBy(0, 40));
  await expect(sheet.getByRole('button', { name: 'Schließen' })).toBeInViewport({ ratio: 0.99 });
  await expect(sheet.getByRole('button', { name: 'Speichern' })).toBeInViewport({ ratio: 0.99 });
});
