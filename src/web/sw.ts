/// <reference lib="webworker" />
import { cleanupOutdatedCaches, matchPrecache, precache } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

/** Card pictures never change under their address, so one download is enough. */
const PICTURES = 'kartei-pictures';
const MAX_PICTURES = 4000;

/**
 * First parts of the addresses in app/routes.tsx. Every other page comes from the network, above all the way back from
 * a sign-in page in front of Kartei. That one may also lead to a known address with a query, which the app never uses.
 */
const SCREENS = new Set(['', 'sammlung', 'karte', 'suchen', 'sets', 'scannen', 'auswertung', 'mehr']);

// The whole app is stored on the device: it starts without waiting and works after the server got a new version.
precache(self.__WB_MANIFEST);
cleanupOutdatedCaches();

self.addEventListener('message', (event) => {
  if (event.data === 'activate') void self.skipWaiting();
});

const prune = async () => {
  const cache = await caches.open(PICTURES);
  const stored = await cache.keys();
  // Oldest first. Some room is made at once so this does not happen for every new picture.
  if (stored.length > MAX_PICTURES)
    await Promise.all(stored.slice(0, stored.length - MAX_PICTURES * 0.9).map((request) => cache.delete(request)));
};

self.addEventListener('activate', (event) => event.waitUntil(Promise.all([self.clients.claim(), prune()])));

const page = async (request: Request): Promise<Response> => (await matchPrecache('/index.html')) ?? fetch(request);

const file = async (request: Request): Promise<Response> => (await matchPrecache(request)) ?? fetch(request);

const picture = async (request: Request): Promise<Response> => {
  const cache = await caches.open(PICTURES);
  const stored = await cache.match(request);
  if (stored) return stored;
  const response = await fetch(request);
  // A sign-in page in front of Kartei may come instead of the picture.
  const isPicture = response.status === 200 && response.headers.get('content-type')?.startsWith('image/');
  if (isPicture) await cache.put(request, response.clone()).catch(() => {});
  return response;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname, search } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (pathname.startsWith('/api/img/') || pathname.startsWith('/api/photos/')) event.respondWith(picture(request));
  else if (pathname.startsWith('/api/')) return;
  else if (request.mode !== 'navigate') event.respondWith(file(request));
  else if (!search && SCREENS.has(pathname.split('/')[1]!)) event.respondWith(page(request));
});
