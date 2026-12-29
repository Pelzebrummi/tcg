import { serverVersion } from './api.ts';
import { createStore } from './store.ts';

/*
 * Brings new versions into the installed app. iOS keeps a home screen app suspended for days and does not look for
 * updates by itself when it comes back, so the app asks.
 */

/** True when a new version is ready and a reload shows it. */
export const updateReady = createStore(false);

const holds = new Set<symbol>();

/** Prevents an automatic reload, for example while a scan waits for confirmation. Returns the release. */
export const holdUpdates = (): (() => void) => {
  const hold = Symbol('hold');
  holds.add(hold);
  return () => holds.delete(hold);
};

const typing = () => document.activeElement?.matches('input, textarea, select') ?? false;
const isQuiet = () => holds.size === 0 && !typing() && !document.querySelector('[role=dialog], [role=alertdialog]');

const RELOADED_FOR = 'kartei-reloaded-for';
let registration: ServiceWorkerRegistration | undefined;
let newest = __VERSION__;
let lastCheck = 0;
let isReloading = false;

const reload = () => {
  if (isReloading) return;
  isReloading = true;
  location.reload();
};

/** Switches to the new version. */
export const applyUpdate = (): void => {
  sessionStorage.setItem(RELOADED_FOR, newest);
  // With a waiting service worker the reload follows on controllerchange.
  if (registration?.waiting) registration.waiting.postMessage('activate');
  else reload();
};

const check = async (): Promise<void> => {
  if (Date.now() - lastCheck < 60_000) return;
  lastCheck = Date.now();
  // Fails without a connection. The next return to the app asks again.
  await registration?.update().catch(() => {});
};

/** Coming back to the app is the moment at which a reload disturbs least. */
const onReturn = () => {
  if (document.hidden) return;
  const already = sessionStorage.getItem(RELOADED_FOR) === newest;
  if (updateReady.get() && !already && isQuiet()) applyUpdate();
  else void check();
};

const follow = (worker: ServiceWorker | null) =>
  worker?.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) updateReady.set(true);
  });

export const startUpdates = async (): Promise<void> => {
  serverVersion.on((version) => {
    if (version === __VERSION__ || version === newest) return;
    newest = version;
    if (registration) {
      lastCheck = 0;
      void check();
    } else updateReady.set(true);
  });
  document.addEventListener('visibilitychange', onReturn);
  // A part of the app that is loaded later is gone after an update on the server.
  addEventListener('vite:preloadError', (event) => {
    if (sessionStorage.getItem(RELOADED_FOR) === newest) return;
    event.preventDefault();
    applyUpdate();
  });

  // Service workers need HTTPS. Without them the app still works, only not offline.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const wasControlled = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (wasControlled) reload();
  });
  registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined);
  if (!registration) return;
  if (registration.waiting && wasControlled) updateReady.set(true);
  follow(registration.installing);
  registration.addEventListener('updatefound', () => follow(registration?.installing ?? null));
};
