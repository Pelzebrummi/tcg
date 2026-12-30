import { toast } from '../ui/Toaster.tsx';
import { api, messageOf, serverVersion } from './api.ts';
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

/** Somebody is in a field, or has typed what to search for. A reload would lose that. */
const isTyped = () =>
  document.activeElement?.matches('input, textarea, select') ||
  [...document.querySelectorAll<HTMLInputElement>('[type=search]')].some(({ value }) => value !== '');
const isQuiet = () => holds.size === 0 && !isTyped() && !document.querySelector('[role=dialog], [role=alertdialog]');

const RELOADED_FOR = 'kartei-reloaded-for';
let registration: ServiceWorkerRegistration | undefined;
let newest = __VERSION__;
let lastCheck = 0;
let isReloading = false;
/** Whether the new version was asked for in this window. */
let isWanted = false;

const reload = () => {
  if (isReloading) return;
  isReloading = true;
  location.reload();
};

const ignore = () => {};

let asked: Promise<unknown> | null = null;
/** Asks the server whether it is there, and which version it has. */
export const askServer = (): Promise<unknown> => {
  asked ??= api.get('/api/health', { timeout: 4000 }).finally(() => {
    asked = null;
  });
  return asked;
};

/**
 * Fails when a reload would lead out of the app: only a service worker brings it back without the server. The browser
 * would show an error page instead, and on the home screen nothing leads back from there.
 */
const ensureReturn = async (): Promise<unknown> => navigator.serviceWorker?.controller ?? askServer();

const switchOver = () => {
  sessionStorage.setItem(RELOADED_FOR, newest);
  isWanted = true;
  // With a waiting service worker the reload follows on controllerchange.
  if (registration?.waiting) registration.waiting.postMessage('activate');
  else reload();
};

/** Loads the app anew, in the newest version there is. */
export const applyUpdate = (): Promise<void> =>
  ensureReturn().then(switchOver, (error: unknown) => toast(messageOf(error), { kind: 'error' }));

/** False when a reload would disturb, or was already tried for this version. */
const mayReload = () => isQuiet() && sessionStorage.getItem(RELOADED_FOR) !== newest;

const check = async (): Promise<void> => {
  if (Date.now() - lastCheck < 60_000) return;
  lastCheck = Date.now();
  // Fails without a connection. The next return to the app asks again.
  await registration?.update().catch(() => {});
};

/** Coming back to the app is the moment at which a reload disturbs least. */
const onReturn = () => {
  if (document.hidden) return;
  if (updateReady.get() && mayReload()) ensureReturn().then(() => mayReload() && switchOver(), ignore);
  else void check();
};

/** A part of the app that is loaded later is missing. Only a new version is a reason to reload, not a lost connection. */
const onMissingPart = () => void askServer().then(() => newest !== __VERSION__ && mayReload() && switchOver(), ignore);

/**
 * The browser has stored the app anew. In WebKit a renewed certificate of the address is reason enough for that, so the
 * version of the server decides. It comes with every answer.
 */
const offer = () => {
  if (newest === __VERSION__) askServer().catch(ignore);
  else updateReady.set(true);
};

const follow = (worker: ServiceWorker | null) =>
  worker?.addEventListener('statechange', () => {
    const { controller } = navigator.serviceWorker;
    // In WebKit the first worker can be in control already. It is not a new version.
    if (worker.state === 'installed' && controller && controller !== worker) offer();
  });

export const startUpdates = async (): Promise<void> => {
  // The last reload has brought what it was for.
  if (sessionStorage.getItem(RELOADED_FOR) === __VERSION__) sessionStorage.removeItem(RELOADED_FOR);
  serverVersion.on((version) => {
    if (version === __VERSION__ || version === newest) return;
    newest = version;
    if (registration && !registration.waiting) {
      lastCheck = 0;
      void check();
    } else updateReady.set(true);
  });
  document.addEventListener('visibilitychange', onReturn);
  addEventListener('vite:preloadError', onMissingPart);

  // Service workers need HTTPS. Without them the app still works, only not offline.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // The first installation takes over the page it came with. Every change after that means another version.
  let isControlled = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // It happens in all windows at once. What is open or typed in the others must not get lost.
    if (!isControlled) isControlled = true;
    else if (isWanted || isQuiet()) reload();
    else updateReady.set(true);
  });
  registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => undefined);
  if (!registration) return;
  if (registration.waiting && isControlled) offer();
  follow(registration.installing);
  registration.addEventListener('updatefound', () => follow(registration?.installing ?? null));
};
