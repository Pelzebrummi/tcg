import { beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';

type Worker = EventTarget & { state: string; postMessage(message: string): void };

/** Runs the start of the app anew, and takes its listeners away after the test. */
const load = async () => {
  const listeners = [vi.spyOn(document, 'addEventListener'), vi.spyOn(window, 'addEventListener')];
  const reload = vi.spyOn(location, 'reload').mockImplementation(() => {});
  onTestFinished(() => {
    for (const [i, { mock }] of listeners.entries())
      for (const [type, listener] of mock.calls) [document, window][i]!.removeEventListener(type, listener);
    vi.restoreAllMocks();
  });
  vi.resetModules();
  const update = await import('./update.ts');
  const { serverVersion } = await import('./api.ts');
  await update.startUpdates();
  const comeBack = async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { ...update, reload, serverVersion, comeBack };
};

/** Starts the app in a browser whose service worker the test moves through its life. */
const start = async ({ isControlled }: { isControlled: boolean }) => {
  const registration = Object.assign(new EventTarget(), {
    waiting: null as Worker | null,
    installing: null as Worker | null,
    update: async () => {},
  });
  const container = Object.assign(new EventTarget(), {
    controller: isControlled ? {} : null,
    register: async () => registration,
  });
  const takeOver = () => {
    container.controller = {};
    container.dispatchEvent(new Event('controllerchange'));
  };
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
  vi.stubEnv('PROD', true);
  onTestFinished(() => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    vi.unstubAllEnvs();
  });
  const app = await load();
  return {
    ...app,
    takeOver,
    /** The browser stores the app for the first time. In WebKit the worker is in control before it says so. */
    installFirst: () => {
      const worker: Worker = Object.assign(new EventTarget(), { state: 'installing', postMessage: takeOver });
      registration.installing = worker;
      registration.dispatchEvent(new Event('updatefound'));
      worker.state = 'installed';
      container.controller = worker;
      worker.dispatchEvent(new Event('statechange'));
    },
    /** The server says it has this version, and the browser has stored another one than it runs. */
    deploy: (version: string) => {
      app.serverVersion.emit(version);
      const worker: Worker = Object.assign(new EventTarget(), { state: 'installing', postMessage: takeOver });
      registration.installing = worker;
      registration.dispatchEvent(new Event('updatefound'));
      worker.state = 'installed';
      registration.waiting = worker;
      worker.dispatchEvent(new Event('statechange'));
    },
  };
};

beforeEach(() => sessionStorage.clear());

test('a new version is offered at once and loads by itself when one comes back to the app', async () => {
  const app = await start({ isControlled: true });
  app.deploy('1.1.0');
  expect(app.updateReady.get()).toBe(true);
  expect(app.reload).not.toHaveBeenCalled();
  await app.comeBack();
  expect(app.reload).toHaveBeenCalledTimes(1);
});

test('it waits while a sheet is open, while somebody types and while a task is not finished', async () => {
  const app = await start({ isControlled: true });
  app.deploy('1.1.0');
  const sheet = document.body.appendChild(document.createElement('div'));
  sheet.setAttribute('role', 'dialog');
  await app.comeBack();
  sheet.remove();
  const input = document.body.appendChild(document.createElement('input'));
  input.focus();
  await app.comeBack();
  input.remove();
  const release = app.holdUpdates();
  await app.comeBack();
  expect(app.reload).not.toHaveBeenCalled();
  release();
  await app.comeBack();
  expect(app.reload).toHaveBeenCalledTimes(1);
});

test('the first installation leaves the page alone, an update after it does not', async () => {
  const app = await start({ isControlled: false });
  app.takeOver();
  expect(app.reload).not.toHaveBeenCalled();
  app.deploy('1.1.0');
  await app.applyUpdate();
  expect(app.reload).toHaveBeenCalledTimes(1);
});

test('the first installation is no new version', async () => {
  const app = await start({ isControlled: false });
  app.installFirst();
  expect(app.updateReady.get()).toBe(false);
});

test('the version after one that was loaded this way loads as well, even if only the browser knows about it', async () => {
  sessionStorage.setItem('kartei-reloaded-for', __VERSION__);
  const app = await start({ isControlled: true });
  app.deploy(__VERSION__);
  await app.comeBack();
  expect(app.reload).toHaveBeenCalledTimes(1);
});

test('a version that does not arrive is not loaded again and again', async () => {
  const before = await start({ isControlled: true });
  before.deploy('1.1.0');
  await before.comeBack();
  // The page starts anew and is still the old version.
  const after = await start({ isControlled: true });
  after.reload.mockClear();
  after.deploy('1.1.0');
  await after.comeBack();
  expect(after.reload).not.toHaveBeenCalled();
  await after.applyUpdate();
  expect(after.reload).toHaveBeenCalledTimes(1);
});

describe('without a service worker, as in the home network without HTTPS', () => {
  const online = (version: string) => async () => Response.json({}, { headers: { 'x-kartei-version': version } });
  const offline = () => Promise.reject(new TypeError('Failed to fetch'));
  const answers = (answer: () => Promise<Response>) => {
    const fetch = vi.fn(answer);
    vi.stubGlobal('fetch', fetch);
    onTestFinished(() => void vi.unstubAllGlobals());
    return fetch;
  };
  /** Longer than two attempts to reach the server. */
  const pause = () => new Promise((resolve) => setTimeout(resolve, 500));
  const missPart = () => window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));

  test('a new version waits for the connection, because the browser would show an error page', async () => {
    const app = await load();
    app.serverVersion.emit('1.1.0');
    expect(app.updateReady.get()).toBe(true);
    answers(offline);
    await app.comeBack();
    await pause();
    expect(app.reload).not.toHaveBeenCalled();
    answers(online('1.1.0'));
    await app.comeBack();
    await vi.waitFor(() => expect(app.reload).toHaveBeenCalledTimes(1));
  });

  test('it does not load over a sheet that was opened while the server was asked', async () => {
    const app = await load();
    app.serverVersion.emit('1.1.0');
    const fetch = answers(online('1.1.0'));
    void app.comeBack();
    const sheet = document.body.appendChild(document.createElement('div'));
    sheet.setAttribute('role', 'dialog');
    onTestFinished(() => sheet.remove());
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await pause();
    expect(app.reload).not.toHaveBeenCalled();
  });

  test('parts of the app that cannot be fetched leave the page alone while the version is the same', async () => {
    const app = await load();
    const lost = answers(offline);
    missPart();
    missPart();
    await pause();
    // One question for all of them, repeated once.
    expect(lost).toHaveBeenCalledTimes(2);
    answers(online(__VERSION__));
    missPart();
    await pause();
    expect(app.reload).not.toHaveBeenCalled();
  });

  test('parts that are gone with the old version load the new one', async () => {
    const app = await load();
    answers(online('1.1.0'));
    missPart();
    missPart();
    await vi.waitFor(() => expect(app.reload).toHaveBeenCalled());
    await pause();
    expect(app.reload).toHaveBeenCalledTimes(1);
  });
});
