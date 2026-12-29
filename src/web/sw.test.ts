import { expect, test, vi } from 'vitest';
import { ROUTES } from './app/routes.tsx';

vi.mock('workbox-precaching', () => ({
  precache: () => {},
  cleanupOutdatedCaches: () => {},
  matchPrecache: async () => new Response('app'),
}));
await import('./sw.ts');

/** The answer of the service worker. Undefined when it leaves the request to the browser. */
const ask = (path: string, mode: RequestMode): Promise<Response> | undefined => {
  const respondWith = vi.fn<(answer: Promise<Response>) => void>();
  const request = { method: 'GET', mode, url: location.origin + path };
  dispatchEvent(Object.assign(new Event('fetch'), { request, respondWith }));
  return respondWith.mock.calls[0]?.[0];
};

/** Whether the stored app appears at an address. Otherwise the browser asks the server. */
const opensApp = (path: string): boolean => ask(path, 'navigate') !== undefined;

test('every screen opens from the device', () => {
  for (const { path } of ROUTES) expect(opensApp(path.replace(/[:*]\w+/, '1')), path).toBe(true);
});

test('the way back from a sign-in page in front of Kartei goes to the network', () => {
  for (const path of [
    '/api/return',
    '/cdn-cgi/access/authorized?nonce=1&state=2',
    '/outpost.goauthentik.io/callback?code=1',
    '/oauth2/callback?code=1',
    '/?code=1',
  ])
    expect(opensApp(path), path).toBe(false);
});

test('a picture is stored, a sign-in page that comes instead of it is not', async () => {
  const put = vi.fn(async () => {});
  vi.stubGlobal('caches', { open: async () => ({ match: async () => undefined, put }) });
  const load = (type: string) => {
    vi.stubGlobal('fetch', async () => new Response('', { headers: { 'content-type': type } }));
    return ask('/api/img/pokemon/240/a1', 'no-cors');
  };
  await load('text/html');
  expect(put).not.toHaveBeenCalled();
  await load('image/webp');
  expect(put).toHaveBeenCalledOnce();
});
