import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy } from 'react';
import { beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { sampleRow } from '#shared/report/sample.ts';
import { bootstrap, fakeServer, lookAround, setCollection, show } from '../testing.tsx';
import { dismissToast, toast } from '../ui/Toaster.tsx';
import { bootstrapQuery, queryClient } from './queries.ts';
import { router } from './router.ts';
import { ROUTES } from './routes.tsx';
import { Shell } from './Shell.tsx';
import { updateReady } from './update.ts';

const status = {
  version: '1.0.0',
  games: [],
  recognition: { state: 'ready', progress: null, message: null },
  jobs: [],
  backupDay: null,
  danger: null,
  warnings: [],
};

const open = async (path: string) => {
  router.tab(path);
  await waitFor(() => expect(router.place()).toMatchObject({ path, index: 0 }));
  fakeServer({ 'GET /api/status': status, 'GET /api/users': [bootstrap.user], 'POST /api/history': { points: [] } });
  setCollection([]);
  show(<Shell bootstrap={bootstrap} />);
  return within(screen.getByRole('navigation', { name: 'Bereiche' }));
};
const heading = (name: string) => screen.findByRole('heading', { name, level: 1 });
const { happyDOM } = window as unknown as { happyDOM: { setViewport(size: { width: number; height: number }): void } };

describe.each([
  { layout: 'tab bar of the phone', width: 390 },
  { layout: 'sidebar of the desktop', width: 1440 },
])('the $layout', ({ width }) => {
  beforeEach(() => {
    happyDOM.setViewport({ width, height: 844 });
    onTestFinished(() => happyDOM.setViewport({ width: 1024, height: 768 }));
  });

  test('marks where one is, and a second tap leads to the start of the tab and then to its top', async () => {
    const user = userEvent.setup();
    const scrollTo = vi.spyOn(window, 'scrollTo');
    onTestFinished(() => scrollTo.mockRestore());
    const tabs = await open('/mehr');
    await user.click(await screen.findByRole('link', { name: /^Konto/ }));
    await heading('Konto');
    const more = tabs.getByRole('link', { name: 'Mehr' });
    expect(more.getAttribute('aria-current')).toBe('page');
    expect(tabs.getAllByRole('link').filter((link) => link.hasAttribute('aria-current'))).toHaveLength(1);

    lookAround();
    await user.click(more);
    await heading('Mehr');
    expect(router.place()).toMatchObject({ path: '/mehr', index: 0 });
    window.scrollTo(0, 500);
    scrollTo.mockClear();
    lookAround();
    await user.click(more);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
    expect(router.place()).toMatchObject({ path: '/mehr', index: 0 });
  });

  test('leaves a click with the control key to the browser, which opens another window', async () => {
    const user = userEvent.setup();
    const tabs = await open('/mehr');
    let isTaken = true;
    const look = (event: Event) => {
      isTaken = event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener('click', look, { once: true });
    await user.keyboard('{Control>}');
    await user.click(tabs.getByRole('link', { name: 'Übersicht' }));
    expect(isTaken).toBe(false);
    expect(router.place().path).toBe('/mehr');
  });
});

describe('another tab and back', () => {
  /** Opens a page of "Mehr", looks at another tab and returns. */
  const wander = async (width: number) => {
    happyDOM.setViewport({ width, height: 844 });
    onTestFinished(() => happyDOM.setViewport({ width: 1024, height: 768 }));
    const user = userEvent.setup();
    const tabs = await open('/mehr');
    await user.click(await screen.findByRole('link', { name: /^Konto/ }));
    await heading('Konto');
    lookAround();
    await user.click(tabs.getByRole('link', { name: 'Sammlung' }));
    await heading('Sammlung');
    lookAround(5000);
    await user.click(tabs.getByRole('link', { name: 'Mehr' }));
  };

  test('finds what was open there on the phone', async () => {
    await wander(390);
    await heading('Konto');
    expect(router.place()).toMatchObject({ path: '/mehr/konto', index: 1 });
  });

  test('begins with the start of the area on the desktop', async () => {
    await wander(1440);
    await heading('Mehr');
    expect(router.place()).toMatchObject({ path: '/mehr', index: 0 });
  });
});

test('the tab for scanning always leads to the camera', async () => {
  happyDOM.setViewport({ width: 390, height: 844 });
  onTestFinished(() => happyDOM.setViewport({ width: 1024, height: 768 }));
  vi.stubGlobal('isSecureContext', false);
  const user = userEvent.setup();
  const tabs = await open('/scannen');
  act(() => router.push('/mehr/konto'));
  await heading('Konto');
  expect(tabs.getByRole('link', { name: /^Scannen/ }).getAttribute('aria-current')).toBe('page');
  await user.click(tabs.getByRole('link', { name: 'Mehr' }));
  await heading('Mehr');
  lookAround();
  await user.click(tabs.getByRole('link', { name: /^Scannen/ }));
  await waitFor(() => expect(router.place()).toMatchObject({ path: '/scannen', index: 0 }));
});

test('an address that does not exist leads back to the overview', async () => {
  const user = userEvent.setup();
  await open('/gibt/es/nicht');
  await user.click(screen.getByRole('button', { name: 'Zur Übersicht' }));
  await heading('Übersicht');
});

test('a screen that does not open leaves the rest usable, and the app loads anew only when the server answers', async () => {
  const user = userEvent.setup();
  const lost = () => Promise.reject(new TypeError('Failed to fetch'));
  const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const sources = ROUTES.find(({ path }) => path === '/mehr/quellen')!;
  const before = { ...sources };
  Object.assign(sources, { loaded: null, Later: lazy(lost) });
  const renew = vi.spyOn(sources, 'renew');
  onTestFinished(() => {
    Object.assign(sources, before);
    reload.mockRestore();
    errors.mockRestore();
  });

  const tabs = await open('/mehr/quellen');
  const again = await screen.findByRole('button', { name: 'App neu laden' });
  // The next visit fetches it again.
  expect(renew).toHaveBeenCalledTimes(1);
  vi.stubGlobal('fetch', lost);
  await user.click(again);
  expect(await screen.findByText(/^Kartei ist gerade nicht erreichbar/)).toBeTruthy();
  expect(reload).not.toHaveBeenCalled();

  fakeServer({ 'GET /api/health': { ok: true, version: '1.0.0' }, 'GET /api/status': status });
  await user.click(again);
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  await user.click(tabs.getByRole('link', { name: 'Mehr' }));
  await heading('Mehr');
});

test('on the home screen the device is asked to keep the stored collection', async () => {
  const persist = vi.fn(async () => true);
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { storage: { persist } }));
  await open('/mehr');
  expect(persist).not.toHaveBeenCalled();
  cleanup();
  Object.assign(navigator, { standalone: true });
  await open('/mehr');
  expect(persist).toHaveBeenCalledTimes(1);
});

test('the second of two quick taps does not reach what the first one has brought to light', async () => {
  const user = userEvent.setup();
  await open('/mehr');
  await user.click(await screen.findByRole('link', { name: /^Konto/ }));
  await heading('Konto');
  const back = screen.getByRole('button', { name: /Mehr/ });
  await user.click(back);
  expect(router.place().path).toBe('/mehr/konto');
  lookAround();
  await user.click(back);
  await heading('Mehr');
});

test('the second of two quick taps counts when the first one has changed nothing but the address', async () => {
  const user = userEvent.setup();
  await open('/mehr');
  const count = vi.fn(() => router.rename('/mehr'));
  const button = document.body.appendChild(document.createElement('button'));
  onTestFinished(() => button.remove());
  button.addEventListener('click', count);
  await user.click(button);
  await user.click(button);
  expect(count).toHaveBeenCalledTimes(2);
});

test('a tap right after typing is meant, however close to the one before', async () => {
  const user = userEvent.setup();
  await open('/mehr');
  await user.click(await screen.findByRole('link', { name: /^Konto/ }));
  await heading('Konto');
  fireEvent.input(document.body);
  await user.click(screen.getByRole('button', { name: /Mehr/ }));
  await heading('Mehr');
});

test('what was entered in a form when the page was loaded anew is offered as soon as the collection is there', async () => {
  const user = userEvent.setup();
  await open('/sammlung');
  queryClient.setQueryData(bootstrapQuery.queryKey, bootstrap);
  act(() => setCollection([sampleRow()]));
  act(() => router.push('/sammlung/1'));
  await user.click(await screen.findByRole('button', { name: 'Bearbeiten' }));
  lookAround();
  await user.click(await screen.findByRole('radio', { name: 'GD' }));
  dispatchEvent(new Event('pagehide'));
  cleanup();
  router.closeSheet();
  queryClient.clear();

  fakeServer({ 'GET /api/collection': { rows: [sampleRow()] } });
  show(<Shell bootstrap={bootstrap} />);
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  expect((await screen.findByRole<HTMLInputElement>('radio', { name: 'GD' })).checked).toBe(true);
});

test('a new version is offered', async () => {
  await open('/mehr');
  act(() => updateReady.set(true));
  onTestFinished(() => {
    dismissToast();
    updateReady.set(false);
  });
  expect(await screen.findByText('Eine neue Version ist bereit.')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /Neu laden/ }).length).toBeGreaterThan(0);
});

test('a new version waits until a form that would be lost is not offered any more', async () => {
  await open('/mehr');
  onTestFinished(() => {
    dismissToast();
    updateReady.set(false);
  });
  act(() => toast('Glurak: Änderungen nicht gespeichert', { action: { label: 'Zurückholen', run: () => {} } }));
  act(() => updateReady.set(true));
  expect(screen.queryByText('Eine neue Version ist bereit.')).toBe(null);
  fireEvent.click(screen.getByRole('button', { name: 'Zurückholen' }));
  expect(screen.getByText('Eine neue Version ist bereit.')).toBeTruthy();
});

test('a new version is not offered above a sheet, but once when it is closed', async () => {
  await open('/mehr');
  await heading('Mehr');
  onTestFinished(() => {
    dismissToast();
    updateReady.set(false);
  });
  const offer = () => screen.queryByText('Eine neue Version ist bereit.');
  act(() => router.openSheet('entwurf'));
  await waitFor(() => expect(router.place().sheets).toHaveLength(1));
  act(() => updateReady.set(true));
  expect(offer()).toBe(null);
  act(() => router.closeSheet());
  await waitFor(() => expect(offer()).toBeTruthy());

  act(dismissToast);
  act(() => router.openSheet('entwurf'));
  await waitFor(() => expect(router.place().sheets).toHaveLength(1));
  act(() => router.closeSheet());
  await waitFor(() => expect(router.place().sheets).toHaveLength(0));
  expect(offer()).toBe(null);
});
