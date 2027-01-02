// Shared by the tests of all screens. Not part of the app.
import { QueryClientProvider } from '@tanstack/react-query';
import { type RenderResult, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { onTestFinished, vi } from 'vitest';
import type { Bootstrap, Settings } from '#shared/api.ts';
import type { CollectionRow, PrintDetail } from '#shared/card.ts';
import { DEFAULT_FACTORS } from '#shared/conditions.ts';
import { SAMPLE_DAY, SAMPLE_GAMES, sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { BootstrapContext, collectionQuery, queryClient } from './app/queries.ts';
import { router } from './app/router.ts';
import { dismissToast, Toaster } from './ui/Toaster.tsx';

export const settings: Settings = {
  preferredLang: { pokemon: 'de', cyberpunk: 'en' },
  defaultCondition: 'NM',
  keepPhotos: true,
  seriesMode: false,
  factors: { on: false, percent: DEFAULT_FACTORS },
  theme: 'system',
};

export const bootstrap: Bootstrap = {
  user: { id: 1, name: 'Anna', admin: true },
  settings,
  games: SAMPLE_GAMES,
};

/** Someone looks at the screen, so that the next tap is not the second one of a double tap. Then the clock stands still. */
export const lookAround = (ms = 1000): void => {
  const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + ms);
  onTestFinished(() => clock.mockRestore());
};

/** Renders a screen or a part of it with everything it finds inside the app. */
export const show = (element: ReactNode, change: Partial<Bootstrap> = {}): RenderResult => {
  // Sheets live in the browser history, which all tests of a file share. So are messages that wait for others to go.
  onTestFinished(async () => {
    dismissToast();
    router.closeSheet(Number.POSITIVE_INFINITY);
    await vi.waitUntil(() => router.place().sheets.length === 0);
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <BootstrapContext value={{ ...bootstrap, ...change }}>{element}</BootstrapContext>
      <Toaster />
    </QueryClientProvider>,
  );
};

/** The collection as if the server had just sent it. */
export const setCollection = (rows: CollectionRow[]): void => {
  queryClient.setQueryData(collectionQuery.queryKey, { rows, etag: null });
};

export interface Call {
  method: string;
  /** Path with query, for example /api/catalog/search?q=x */
  url: string;
  // biome-ignore lint/suspicious/noExplicitAny: tests look into bodies of every shape
  body: any;
  /** What the server knows a request again by when it comes twice. */
  id?: string | undefined;
}
type Answer = unknown | Response | ((call: Call) => unknown);

/**
 * Stands in for the server until the end of the test. Later answers win over earlier ones. A request without an answer
 * gets 404, which screens must survive.
 */
export const fakeServer = (answers: Record<string, Answer> = {}) => {
  const calls: Call[] = [];
  const known = new Map(Object.entries(answers));
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const call: Call = {
      method: init.method ?? 'GET',
      url: input,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
      id: new Headers(init.headers).get('idempotency-key') ?? undefined,
    };
    calls.push(call);
    const answer = known.get(`${call.method} ${input}`) ?? known.get(`${call.method} ${input.split('?')[0]}`);
    if (answer === undefined) return Response.json({ code: 'not-found', message: 'Nicht gefunden.' }, { status: 404 });
    const result = typeof answer === 'function' ? await answer(call) : answer;
    return result instanceof Response ? result.clone() : Response.json(result);
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
    queryClient.clear();
  });
  return {
    calls,
    /** Requests with this method and path, for example sent('POST /api/entries'). */
    sent: (route: string) => calls.filter(({ method, url }) => `${method} ${url.split('?')[0]}` === route),
    /** server.on('GET /api/scans', []) or with a function that gets the call. */
    on: (route: string, answer: Answer) => void known.set(route, answer),
  };
};

/** A refusal as the server words it. */
export const refusal = (status: number, code: string, message: string): Response =>
  Response.json({ code, message }, { status, headers: { 'x-kartei-version': '1.0.0' } });

/** A German card with two variants that also exists in Japanese. */
export const samplePrint = (changes: Partial<PrintDetail> = {}): PrintDetail => {
  const { game, lang, product, name, nameAlt, number, numberSort, set } = sampleRow();
  const { rarity, rarityRank, category, artist, image, attrs } = sampleRow();
  const variant = { finish: null, edition: null, stamp: null, tell: null, image: null, foil: null };
  const price = { origin: 'cardmarket' as const, day: SAMPLE_DAY, flags: [] };
  return {
    ...{ game, lang, product, name, nameAlt, number, numberSort, set },
    ...{ rarity, rarityRank, category, artist, image, attrs },
    key: 'pokemon/german/testset/001',
    langs: ['de'],
    variants: [
      { ...variant, key: 'normal', label: 'Normal', isDefault: true, price: { ...price, value: 450 } },
      { ...variant, key: 'reverse', label: 'Reverse Holo', isDefault: false, price: { ...price, value: 1200 } },
    ],
    owned: 0,
    text: null,
    siblings: [{ key: 'pokemon/japanese/testset/005', lang: 'ja', setName: 'テスト', number: '005/080' }],
    published: [],
    links: [],
    ...changes,
  };
};

/** The sealed German trainer box of `sampleProduct`, or another product, which also exists in English. */
export const sampleBox = (changes: Partial<PrintDetail> = {}): PrintDetail => {
  const row = sampleProduct({ product: changes.product ?? 'etb' });
  const { printKey, product, name, number, numberSort, rarity, rarityRank, category, artist, attrs, price } = row;
  const [variant] = samplePrint().variants;
  return samplePrint({
    ...{ product, name, number, numberSort, rarity, rarityRank, category, artist, attrs },
    key: printKey,
    variants: [{ ...variant!, key: row.variantKey, label: row.variant, price }],
    siblings: [{ key: printKey.replace(/de$/, 'en'), lang: 'en', setName: 'Test Set', number: null }],
    ...changes,
  });
};
