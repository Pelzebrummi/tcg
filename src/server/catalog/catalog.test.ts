import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { GameModule } from '#games/types.ts';
import type { PriceHistory, SearchResult, SetAnswer, SetInfo } from '#shared/api.ts';
import type { PrintDetail } from '#shared/card.ts';
import { dayNumber } from '#shared/days.ts';
import { openCatalogDb } from '../db/open.ts';
import { GUEST, OWNER, pokemonSample, setPrice, type TestContext, TODAY, testContext, testServer } from '../testing.ts';
import { printDetail } from './detail.ts';
import { priceHistory } from './history.ts';
import { registerCatalog } from './routes.ts';
import { importInstead, importMoreCards, own } from './sample.ts';
import { listSets } from './sets.ts';

const DE = 'pokemon/german/perfect-order';
const JA = 'pokemon/japanese/nihil-zero';
const KO = 'pokemon/korean/nullifying-zero';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await testContext();
});
afterEach(() => ctx.close());

const writeCatalog = (sql: string, ...params: unknown[]) => {
  const db = openCatalogDb(ctx.paths.catalogDb);
  db.prepare(sql).run(...params);
  db.close();
};

describe('listSets', () => {
  test('lists the sets of a language, newest first, with the distinct prints owned', async () => {
    await importMoreCards(ctx);
    own(ctx, OWNER.id, `${DE}/001`, { variantKey: 'non-holo', quantity: 4 });
    own(ctx, OWNER.id, `${DE}/001`, { variantKey: 'reverse-holo' });
    own(ctx, OWNER.id, `${DE}-old/012`);
    own(ctx, OWNER.id, `${DE}/120`, { removed: true });
    own(ctx, GUEST.id, `${DE}/086`);
    own(ctx, OWNER.id, `${JA}/012`);
    own(ctx, OWNER.id, 'pokemon/products/5001/de', { variantKey: 'product', quantity: 3 });
    const sets = listSets(ctx, OWNER.id, 'pokemon', 'de');
    expect(sets.map((set) => set.code)).toEqual(['POR', 'MEW', null, 'PR-SV', 'BS+', 'S-M']);
    expect(sets[0]).toEqual({
      key: DE,
      name: 'Optimale Ordnung',
      nameAlt: 'Perfect Order',
      code: 'POR',
      series: 'Mega-Entwicklung',
      released: '2026-03-27',
      prints: 4,
      ownedPrints: 2,
      products: 2,
      ownedProducts: 1,
    });
    expect(sets.slice(1).every((set) => set.ownedPrints + set.ownedProducts === 0)).toBe(true);
  });
  test('lists a set of which there are only products', () => {
    own(ctx, OWNER.id, 'pokemon/products/5001/en', { variantKey: 'product', lang: 'en' });
    expect(listSets(ctx, OWNER.id, 'pokemon', 'en')).toMatchObject([
      { name: 'Perfect Order', prints: 0, ownedPrints: 0, products: 1, ownedProducts: 1 },
    ]);
  });
  test('counts only the prints that exist and are owned in the language', () => {
    own(ctx, OWNER.id, 'cyberpunk/MS01-WNC/retail/011', { lang: 'en' });
    own(ctx, OWNER.id, 'cyberpunk/MS01-WNC/retail/168', { lang: 'en' });
    own(ctx, OWNER.id, 'cyberpunk/MS01-WNC/retail/168', { lang: 'fr' });
    const list = (lang: string) =>
      listSets(ctx, OWNER.id, 'cyberpunk', lang).map((set) => [set.name, set.ownedPrints, set.prints]);
    expect(list('fr')).toEqual([['Welcome to Night City', 1, 2]]);
    expect(list('en')).toEqual([
      ['Welcome to Night City', 2, 2],
      ['Welcome to Night City (Beta)', 0, 1],
    ]);
    expect(list('de')).toEqual([]);
  });
});

describe('printDetail', () => {
  test('brings text, the card in other languages, published figures and links', () => {
    const games = ctx.games.map(
      (game): GameModule => ({
        ...game,
        cardLinks: ({ name }) => [{ label: 'Shop', url: `https://shop.test/${name}` }],
      }),
    );
    const detail = printDetail({ ...ctx, games }, OWNER.id, `${DE}/012`)!;
    expect(detail).toMatchObject({ key: `${DE}/012`, name: 'Silvarro ex', owned: 0 });
    expect(detail.text?.blocks[0]?.title).toBe('Phantomfeder');
    expect(detail.siblings).toEqual([
      { key: `${KO}/012`, lang: 'ko', setName: '니힐제로', number: '012/080' },
      { key: `${JA}/012`, lang: 'ja', setName: 'ムニキスゼロ', number: '012/080' },
    ]);
    expect(detail.published).toEqual([
      {
        variantKey: 'holo',
        source: 'cardmarket',
        trend: 450,
        avg7: 450,
        avg30: 450,
        avg: 450,
        low: 450,
      },
    ]);
    expect(detail.links).toEqual([{ label: 'Shop', url: 'https://shop.test/Silvarro ex' }]);
  });
  test('shows figures per variant and marketplace', () => {
    const published = (key: string) =>
      printDetail(ctx, OWNER.id, key)!.published.map((p) => [p.variantKey, p.source, p.trend]);
    expect(published(`${DE}/001`)).toEqual([
      ['non-holo', 'cardmarket', 5],
      ['reverse-holo', 'cardmarket', 20],
    ]);
    expect(published('cyberpunk/MS01-WNC/retail/168')).toEqual([['foil', 'tcgplayer', 160000]]);
  });
  test('works for a renamed key, for a card without relatives and text, and not for an unknown one', () => {
    expect(printDetail(ctx, OWNER.id, `${DE}-old/012`)).toMatchObject({ key: `${DE}/012`, text: { facts: [{}] } });
    expect(printDetail(ctx, OWNER.id, `${DE}/086`)).toMatchObject({ text: null, siblings: [], published: [] });
    expect(printDetail(ctx, OWNER.id, 'manual/1')).toBeNull();
  });
  describe('of a card with several releases', () => {
    type Release = [lang: string, setName: string, released: string, number: string | null, isReprint?: true];
    /** The sets in which the page of the first one's card shows the others. */
    const siblingsOf = async (...releases: Release[]) => {
      const keyOf = ([lang, name]: Release) => `pokemon/${lang}/${name}`;
      await importInstead(ctx, async (out) => {
        for (const release of releases) {
          const [lang, name, released, number, reprint] = release;
          const setKey = keyOf(release);
          out.set({ key: setKey, lang, name, released });
          const card = { setKey, langs: [lang], name: 'Glurak', variants: [{ key: 'holo', label: 'Holo' }] };
          out.print({ ...card, key: `${setKey}/4`, number, group: 'glurak', reprint });
        }
      });
      return printDetail(ctx, OWNER.id, `${keyOf(releases[0]!)}/4`)!.siblings.map(({ setName }) => setName);
    };
    test('names the one with the same number first, even when another one is closer in time', async () => {
      expect(
        await siblingsOf(
          ['de', 'Grundset', '1999-12-09', '4/102'],
          ['en', 'Base Set', '1999-01-09', '4/102'],
          ['en', 'Base Set 2', '2000-02-24', '4/130'],
          ['fr', 'Set de Base', '1999-10-01', '4/102'],
          ['it', 'Set Base', '1999-11-01', '4/102'],
          ['ja', 'Expansion Pack', '1996-10-20', '6'],
        ),
      ).toEqual(['Set Base', 'Set de Base', 'Base Set', 'Expansion Pack', 'Base Set 2']);
    });
    test('names the original before a deck that prints it again with its number', async () => {
      expect(
        await siblingsOf(
          ['de', 'Dunkle Entdecker', '2012-08-01', '63/108'],
          ['en', '2012 World Championships Deck', '2012-08-12', '63/108', true],
          ['en', 'Dark Explorers', '2012-05-09', '63/108'],
        ),
      ).toEqual(['Dark Explorers', '2012 World Championships Deck']);
    });
    test('takes two missing numbers for nothing they have in common', async () => {
      expect(
        await siblingsOf(
          ['ja', 'Expansion Pack', '1996-10-20', null],
          ['en', 'Tropical Mega Battle', '1999-08-26', null],
          ['en', 'Base Set', '1999-01-09', '94/102'],
        ),
      ).toEqual(['Base Set', 'Tropical Mega Battle']);
    });
  });
  test('gives every language its closest release before any language gets a second one', async () => {
    await importInstead(ctx, async (out) => {
      for (const lang of ['de', 'en', 'ja']) {
        for (let year = 2000; year < 2030; year++) {
          const setKey = `pokemon/${lang}/${year}`;
          out.set({ key: setKey, lang, name: `Set ${year}`, released: `${year}-06-01` });
          const variants = [{ key: 'holo', label: 'Holo' }];
          out.print({
            key: `${setKey}/1`,
            setKey,
            langs: [lang],
            name: 'Hyperball',
            number: '1',
            group: 'ball',
            variants,
          });
        }
      }
    });
    const { siblings } = printDetail(ctx, OWNER.id, 'pokemon/de/2010/1')!;
    expect(siblings).toHaveLength(60);
    expect(new Set(siblings.slice(0, 3).map((s) => s.lang))).toEqual(new Set(['de', 'en', 'ja']));
    for (const lang of ['de', 'en', 'ja']) {
      const years = siblings.filter((s) => s.lang === lang).map((s) => Math.abs(Number(s.setName.slice(4)) - 2010));
      expect(years).toHaveLength(20);
      expect(years).toEqual(years.toSorted((a, b) => a - b));
    }
  });
});

describe('priceHistory', () => {
  const addDay = (source: string, product: number, sub: string, day: string, value: number) =>
    writeCatalog('INSERT INTO price_day VALUES (?, ?, ?, ?, ?)', source, product, sub, dayNumber(day), value);
  const addOwn = (entry: number, day: string, value: number | null, quantity = 1) =>
    ctx.db.prepare('INSERT INTO entry_day VALUES (?, ?, ?, ?)').run(entry, dayNumber(day), quantity, value);
  const read = (key: string, variant = 'holo') => priceHistory(ctx, OWNER.id, key, variant).points;

  test('ends with the current value', () => {
    addDay('cardmarket', 1012, '', '2026-12-20', 500);
    addDay('cardmarket', 1012, '', '2026-12-01', 400);
    addDay('cardmarket', 1012, 'alt', '2026-12-10', 9999);
    expect(read(`${DE}/012`)).toEqual([
      { day: '2026-12-01', value: 400 },
      { day: '2026-12-20', value: 500 },
      { day: TODAY, value: 450 },
    ]);
    addDay('cardmarket', 1012, '', TODAY, 440);
    expect(read(`${DE}-old/012`).at(-1)).toEqual({ day: TODAY, value: 450 });
    expect(read(`${DE}/012`)).toHaveLength(3);
  });
  test('does not pretend that an old value is from today', () => {
    addDay('cardmarket', 1012, '', '2026-11-01', 400);
    setPrice(ctx.paths, 'cardmarket', 1012, '', 420, '2026-11-20');
    expect(read(`${DE}/012`).at(-1)).toEqual({ day: '2026-11-20', value: 420 });
  });
  test('reads TCGplayer where Cardmarket has nothing', () => {
    addDay('tcgplayer', 715168, 'Foil', '2026-12-01', 150000);
    expect(read('cyberpunk/MS01-WNC/retail/168', 'foil')).toEqual([
      { day: '2026-12-01', value: 150000 },
      { day: TODAY, value: 160000 },
    ]);
  });
  test("falls back to the user's own values, then to today's value alone", () => {
    expect(read(`${DE}/001`, 'non-holo')).toEqual([{ day: TODAY, value: 5 }]);
    const a = own(ctx, OWNER.id, `${DE}/001`, { variantKey: 'non-holo' });
    const b = own(ctx, OWNER.id, `${DE}/001`, { variantKey: 'non-holo' });
    const foreign = own(ctx, GUEST.id, `${DE}/001`, { variantKey: 'non-holo' });
    addOwn(a, '2026-12-27', 4);
    addOwn(a, '2026-12-28', 10, 3);
    addOwn(b, '2026-12-28', 6, 1);
    addOwn(b, '2026-12-29', null);
    addOwn(foreign, '2026-12-26', 777);
    expect(read(`${DE}/001`, 'non-holo')).toEqual([
      { day: '2026-12-27', value: 4 },
      { day: '2026-12-28', value: 9 },
    ]);
  });
  test('covers cards entered by hand and unknown ones', () => {
    addOwn(own(ctx, OWNER.id, 'manual/7', { variantKey: 'normal' }), '2026-12-28', 1500);
    expect(read('manual/7', 'normal')).toEqual([{ day: '2026-12-28', value: 1500 }]);
    expect(read('pokemon/unknown/1')).toEqual([]);
    expect(read(`${DE}/086`, 'non-holo')).toEqual([]);
  });
});

describe('routes', () => {
  const get = async <T>(url: string) => {
    const app = testServer(ctx, [registerCatalog]);
    const answer = await app.inject(url);
    await app.close();
    return { status: answer.statusCode, body: answer.json() as T };
  };

  test('answer what they promise', async () => {
    const search = await get<SearchResult>('/api/catalog/search?q=silvarro%2012&game=&lang=ja&set=&offset=');
    expect(search.body.prints.map((print) => print.key)).toEqual([`${JA}/012`]);
    expect(search.body.next).toBeNull();
    expect((await get<SearchResult>('/api/catalog/search')).body).toEqual({ prints: [], next: null });
    expect((await get<SetInfo[]>('/api/catalog/sets?game=pokemon&lang=ko')).body).toHaveLength(1);
    expect((await get<PrintDetail>(`/api/catalog/print?key=${DE}/012`)).body.name).toBe('Silvarro ex');
    const history = await get<PriceHistory>(`/api/prices/history?print=${DE}/012&variant=holo`);
    expect(history.body.points).toEqual([{ day: TODAY, value: 450 }]);
  });
  test('find only cards or only products when asked to', async () => {
    const kinds = async (kind: string) =>
      (await get<SearchResult>(`/api/catalog/search?q=optimale&kind=${kind}`)).body.prints.map(
        ({ product }) => product,
      );
    expect(await kinds('product')).toEqual(['display', 'etb', 'etb']);
    expect(await kinds('card')).toEqual([null, null, null, null]);
    expect(await kinds('')).toHaveLength(7);
    expect((await get('/api/catalog/search?q=optimale&kind=box')).status).toBe(400);
  });
  test('bring a whole set at once, by number and then the products', async () => {
    own(ctx, OWNER.id, `${DE}/012`, { quantity: 2 });
    const { body } = await get<SetAnswer>(`/api/catalog/set?key=${DE}`);
    expect(body.map(({ key, owned }) => [key, owned])).toEqual([
      [`${DE}/001`, 0],
      [`${DE}/012`, 2],
      [`${DE}/086`, 0],
      [`${DE}/120`, 0],
      ['pokemon/products/5002/de', 0],
      ['pokemon/products/5001/de', 0],
    ]);
    expect(await get('/api/catalog/set?key=pokemon/german/nowhere')).toEqual({
      status: 404,
      body: { code: 'not-found', message: 'Dieses Set steht nicht im Katalog.' },
    });
  });
  test('refuse nonsense in German', async () => {
    for (const url of [
      '/api/catalog/search?q=a&offset=-1',
      '/api/catalog/search?q=a&offset=abc',
      '/api/catalog/search?q=a&q=b',
      '/api/catalog/search?q=a&game=chess',
      '/api/catalog/search?q=a&lang=%25',
      `/api/catalog/search?q=${'a'.repeat(201)}`,
      '/api/catalog/sets?game=pokemon',
      '/api/catalog/set',
      '/api/catalog/print',
      '/api/prices/history?print=x',
    ]) {
      const { status, body } = await get<{ message: string }>(url);
      expect(status, url).toBe(400);
      expect(body.message, url).toContain('Ungültige Angaben');
    }
    expect((await get('/api/catalog/print?key=pokemon/x')).status).toBe(404);
  });
});

test('an import without the printed text still shows the card', async () => {
  await importInstead(ctx, (out) => pokemonSample({ ...out, text: () => {} }));
  expect(printDetail(ctx, OWNER.id, `${DE}/012`)?.text).toBeNull();
});
