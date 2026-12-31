import { defineConfig, devices } from '@playwright/test';

/*
 * Plays through the built app in the browsers that matter: `npm run build`, then `npm run test:e2e`.
 * Every worker starts a server of its own with a sample catalogue, see tests/e2e/kartei.ts.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'line',
  use: { locale: 'de-DE', timezoneId: 'Europe/Berlin', trace: 'retain-on-failure', acceptDownloads: true },
  projects: [
    {
      name: 'iphone',
      // The visible area of a home screen app on an iPhone 17.
      use: { ...devices['iPhone 15'], viewport: { width: 402, height: 812 } },
    },
    {
      name: 'desktop',
      use: {
        browserName: 'chromium',
        // On a developer's computer the installed Chrome is enough.
        ...(!process.env.CI && { channel: 'chrome' }),
        viewport: { width: 1440, height: 900 },
        launchOptions: {
          // A name without HTTPS that is not localhost, like the address of a server in the home network.
          args: ['--host-resolver-rules=MAP kartei.test 127.0.0.1'],
          // They take room as they do on Windows, except while a sheet is open.
          ignoreDefaultArgs: ['--hide-scrollbars'],
        },
        permissions: ['clipboard-read', 'clipboard-write'],
      },
    },
  ],
});
