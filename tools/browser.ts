/**
 * Opens the app in a browser of its own and takes pictures, for checking the interface by eye.
 *
 *   node tools/browser.ts gallery.html              phone and desktop, light and dark, into .look/
 *   node tools/browser.ts sammlung --phone --dark   only this combination; "." is the start page
 *
 * Addresses have no leading slash, because Git Bash would turn it into a Windows path.
 *
 * Options: --phone --desktop --light --dark --webkit --base=http://localhost:5173 --out=folder --full
 * With KARTEI_LOGIN=name:password it signs in first. For steps in between, import openApp in a script.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { APIRequestContext, Browser, BrowserContext, Page } from '@playwright/test';

// `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install webkit` puts WebKit into node_modules. Chrome is the installed one.
// Playwright reads the variable while it is loaded, so the import has to wait.
process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';
const { chromium, request, webkit } = await import('@playwright/test');

export interface Look {
  size?: 'phone' | 'desktop';
  theme?: 'light' | 'dark';
  /** webkit is close to Safari on the iPhone, chrome is quicker. */
  engine?: 'chrome' | 'webkit';
  base?: string;
}

export interface OpenApp {
  page: Page;
  context: BrowserContext;
  close: () => Promise<void>;
}

type Cookies = Awaited<ReturnType<APIRequestContext['storageState']>>['cookies'];
const signedIn = new Map<string, Promise<Cookies>>();

/** Signs in once per address, because the server slows down whoever signs in many times at once. */
const signIn = (base: string, login: string): Promise<Cookies> => {
  const start = async () => {
    const split = login.indexOf(':');
    const data = { name: login.slice(0, split), password: login.slice(split + 1) };
    const client = await request.newContext({ baseURL: base });
    const answer = await client.post('/api/login', { data });
    if (!answer.ok()) throw new Error(`Anmeldung fehlgeschlagen: ${await answer.text()}`);
    const { cookies } = await client.storageState();
    await client.dispose();
    return cookies;
  };
  const known = signedIn.get(base) ?? start();
  signedIn.set(base, known);
  return known;
};

export const openApp = async (
  address: string,
  { size = 'phone', theme = 'light', engine = 'chrome', base = 'http://localhost:5173' }: Look = {},
): Promise<OpenApp> => {
  const browser: Browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext({
    baseURL: base,
    colorScheme: theme,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    ...(size === 'phone'
      ? // The visible area of a home screen app on an iPhone 17.
        { viewport: { width: 402, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }),
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.error(`[Fehler in der Seite] ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`[Konsole] ${message.text()}`);
  });
  const login = process.env.KARTEI_LOGIN;
  if (login) await context.addCookies(await signIn(base, login));
  await page.goto(address, { waitUntil: 'networkidle' });
  return { page, context, close: () => browser.close() };
};

if (import.meta.main) {
  const args = process.argv.slice(2);
  const addresses = args.filter((arg) => !arg.startsWith('--')).map((arg) => `/${arg.replace(/^[./]+/, '')}`);
  const has = (name: string) => args.includes(`--${name}`);
  const option = (name: string) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const out = option('out') ?? '.look';
  mkdirSync(out, { recursive: true });
  const sizes = (['phone', 'desktop'] as const).filter((size) => has(size) || !(has('phone') || has('desktop')));
  const themes = (['light', 'dark'] as const).filter((theme) => has(theme) || !(has('light') || has('dark')));
  const jobs = addresses.flatMap((address) =>
    sizes.flatMap((size) => themes.map((theme) => ({ address, size, theme }))),
  );
  const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { address, size, theme } = job;
      const app = await openApp(address, {
        size,
        theme,
        engine: has('webkit') ? 'webkit' : 'chrome',
        base: option('base'),
      });
      await app.page.waitForTimeout(400);
      const name = `${address.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'start'}-${size}-${theme}.png`;
      await app.page.screenshot({ path: path.join(out, name), fullPage: has('full') });
      await app.close();
      console.log(path.join(out, name));
    }
  };
  // More browsers at once slow each other down so much that a picture is taken before anything is there.
  await Promise.all(Array.from({ length: 4 }, work));
}
