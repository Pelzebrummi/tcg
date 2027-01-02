import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import type { PriceInfo, PrintDetail } from '#shared/card.ts';
import { SAMPLE_DAY, sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { queryClient } from '../../app/queries.ts';
import { cardPath, matchPath, router } from '../../app/router.ts';
import { ROUTES, RouteScreen } from '../../app/routes.tsx';
import { type Call, fakeServer, refusal, sampleBox, samplePrint, setCollection, show } from '../../testing.tsx';
import CardScreen from './CardScreen.tsx';

const PRINT = 'GET /api/catalog/print';
const HISTORY = 'GET /api/prices/history';

const [normal, reverse] = samplePrint().variants;
const print = samplePrint({
  image: 'bild-normal',
  variants: [normal!, { ...reverse!, image: 'bild-reverse' }],
  published: [
    {
      ...{ variantKey: 'normal', source: 'cardmarket' },
      ...{ trend: 460, avg7: 450, avg30: 431, avg: 422, low: 150 },
    },
  ],
  links: [{ label: 'Cardmarket', url: 'https://www.cardmarket.com/de/Pokemon/Products?idProduct=1' }],
});
const NO_PRICE: PriceInfo = { value: null, origin: null, day: null, flags: [] };

const open = (key = print.key) => {
  // A place of its own, else the variant chosen in the test before would still be chosen.
  router.replace(cardPath(key));
  return show(<CardScreen printKey={key} />);
};
const server = (answer: PrintDetail = print, history: unknown = { points: [] }) => {
  setCollection([]);
  return fakeServer({ [PRINT]: answer, [HISTORY]: history });
};
const picture = () => screen.getByRole('button', { name: /vergrößern/ }).querySelector('img')!;

test('choosing a variant changes the picture, the price, its history and what is added', async () => {
  const user = userEvent.setup();
  const { sent } = server();
  open();
  const price = (await screen.findByRole('heading', { name: 'Preis' })).closest('section')!;
  expect(within(price).getByText('4,50 €', { selector: 'p' })).toBeTruthy();
  expect(within(price).getByText('Günstigstes Angebot').nextSibling?.textContent).toBe('1,50\u00a0€');
  expect(picture().src).toContain('bild-normal');

  await user.click(screen.getByRole('radio', { name: /Reverse Holo/ }));
  expect(within(price).getByText('12,00 €', { selector: 'p' })).toBeTruthy();
  expect(within(price).queryByText('Günstigstes Angebot')).toBe(null);
  expect(picture().src).toContain('bild-reverse');
  await waitFor(() => expect(sent(HISTORY).at(-1)!.url).toContain('variant=reverse'));

  await user.click(screen.getByRole('button', { name: 'In die Sammlung' }));
  const sheet = await screen.findByRole('dialog', { name: 'Hinzufügen' });
  const chosen = await within(sheet).findByRole<HTMLInputElement>('radio', { name: /Reverse Holo/ });
  expect(chosen.checked).toBe(true);
});

test('from a search in one language, a card that exists in several is added in that one', async () => {
  const user = userEvent.setup();
  server({ ...print, langs: ['de', 'en'], siblings: [] });
  const path = cardPath(print.key, 'en');
  router.replace(path);
  const at = ROUTES.map((route) => ({ route, params: matchPath(route.path, path) })).find(({ params }) => params)!;
  await act(at.route.load);
  show(<RouteScreen route={at.route} params={at.params!} />);
  await user.click(await screen.findByRole('button', { name: 'In die Sammlung' }));
  const sheet = within(await screen.findByRole('dialog', { name: 'Hinzufügen' }));
  expect((await sheet.findByRole<HTMLSelectElement>('combobox', { name: 'Sprache' })).selectedOptions[0]!.text).toBe(
    'Englisch',
  );
});

describe('prices', () => {
  test('a card without one says so and never shows 0', async () => {
    server(samplePrint({ variants: [{ ...normal!, price: NO_PRICE }], siblings: [] }));
    const { container } = open();
    expect(await screen.findByText(/zurzeit keinen Preis/)).toBeTruthy();
    expect(screen.getAllByText('kein Preis').length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain('0,00');
  });

  test('a card that is only offered shows what is asked for, but no value', async () => {
    const offered = { ...print.published[0]!, trend: null, avg7: null, avg30: null, avg: null, low: 289 };
    server({
      ...print,
      variants: [{ ...normal!, price: { ...NO_PRICE, flags: ['offer'] } }],
      published: [offered],
    });
    open();
    expect(await screen.findByText(/nur Angebotspreise/)).toBeTruthy();
    expect((await screen.findByText('Günstigstes Angebot')).nextSibling?.textContent).toBe('2,89\u00a0€');
  });

  test('an estimate is marked as one, next to the reason', async () => {
    const price: PriceInfo = { ...normal!.price, flags: ['estimate'] };
    server(samplePrint({ variants: [{ ...normal!, price }] }));
    open();
    const paper = (await screen.findByRole('heading', { name: 'Preis' })).closest('section')!;
    expect(paper.textContent).toContain('Schätzung. Für diese Sprache gibt es keinen Preis.');
    expect(paper.textContent!.match(/Schätzung/g)).toHaveLength(1);
  });

  test('a figure from the USA is in euros like all the others, and says so', async () => {
    const american = {
      ...{ variantKey: 'normal', source: 'tcgplayer' as const },
      ...{ trend: 161, avg7: null, avg30: null, avg: null, low: 70 },
    };
    server({ ...print, published: [...print.published, american] });
    open();
    expect((await screen.findByText('Marktpreis bei TCGplayer')).nextSibling?.textContent).toBe('1,61\u00a0€');
    expect(screen.getByText(/TCGplayer ist in Euro umgerechnet/)).toBeTruthy();
  });
});

describe('the history of the price', () => {
  test('is drawn from two days on', async () => {
    server(print, {
      points: [
        { day: '2026-12-20', value: 400 },
        { day: SAMPLE_DAY, value: 450 },
      ],
    });
    open();
    expect(await screen.findByRole('slider', { name: 'Preisverlauf' })).toBeTruthy();
  });

  test('with a single day there is a sentence instead of an empty chart', async () => {
    server(print, { points: [{ day: SAMPLE_DAY, value: 450 }] });
    open();
    expect(await screen.findByText(/Der Verlauf beginnt am 29.12.2026/)).toBeTruthy();
    expect(screen.queryByRole('slider')).toBe(null);
  });

  test('nothing is promised for cards that are too cheap to be recorded', async () => {
    const cheap = { ...normal!, price: { ...normal!.price, value: 3 } };
    server({ ...print, variants: [cheap] }, { points: [{ day: SAMPLE_DAY, value: 3 }] });
    open();
    expect(await screen.findByText('Auf der Karte')).toBeTruthy();
    expect(screen.queryByText(/Der Verlauf beginnt/)).toBe(null);
  });
});

test('own copies are listed with the value of all pieces and lead to their pages', async () => {
  fakeServer({ [PRINT]: print, [HISTORY]: { points: [] } });
  setCollection([
    sampleRow({
      ...{ id: 7, printKey: print.key, quantity: 3, location: 'Ordner 1' },
      price: { ...normal!.price, value: 500, flags: ['estimate'] },
    }),
    sampleRow({ id: 8, printKey: 'pokemon/german/testset/002' }),
  ]);
  open();
  const own = await screen.findByRole('link', { name: /Near Mint/ });
  expect(own.getAttribute('href')).toBe('/sammlung/7');
  expect(own.textContent).toContain('3 × Normal');
  expect(own.textContent).toContain('Ordner 1');
  expect(own.textContent).toContain('15,00\u00a0€');
  expect(own.textContent).toContain('Schätzung');
  expect(screen.getByText('Du hast 3 davon')).toBeTruthy();
  expect(screen.queryAllByRole('link', { name: /Near Mint/ })).toHaveLength(1);
});

describe('a product', () => {
  const box = sampleBox({ image: 'bild-box' });
  const published = { trend: 6100, avg7: 6000, avg30: 5900, avg: 6050, low: 4500 };

  test('has a page without anything that only a card has', async () => {
    fakeServer({
      [HISTORY]: { points: [] },
      [PRINT]: { ...box, published: [{ variantKey: 'product', source: 'cardmarket', ...published }] },
    });
    setCollection([sampleProduct({ id: 7, location: 'Keller' })]);
    open(box.key);
    expect(await screen.findByRole('heading', { level: 1, name: 'Testset Top-Trainer-Box' })).toBeTruthy();
    const about = (await screen.findByRole('heading', { name: 'Über das Produkt' })).closest('section')!;
    expect(within(about).getByText('Produktart').nextSibling?.textContent).toBe('Top-Trainer-Box');
    for (const label of ['Nummer', 'Kartenart', 'Variante', 'Auf der Karte', 'Illustration'])
      expect(screen.queryByText(label)).toBe(null);
    expect(screen.getByText('Du hast eins davon')).toBeTruthy();
    expect(screen.getByText(/^Die Preise gelten für versiegelte Ware\./)).toBeTruthy();
    expect(screen.queryByText(/weder den Zustand/)).toBe(null);
    const own = screen.getByRole('link', { name: /Keller/ });
    expect(own.textContent).toContain('Versiegelt, Keller');
    expect(screen.getByRole('link', { name: /Englisch/ })).toBeTruthy();
  });

  test('without a price says so in its own words', async () => {
    const [variant] = box.variants;
    server({ ...box, variants: [{ ...variant!, price: NO_PRICE }], siblings: [] });
    open(box.key);
    expect(await screen.findByText(/^Für dieses Produkt gibt es zurzeit keinen Preis\./)).toBeTruthy();
  });

  test('is shown whole, also when its picture is enlarged', async () => {
    const user = userEvent.setup();
    server(box);
    open(box.key);
    await screen.findByRole('heading', { name: 'Über das Produkt' });
    await user.click(screen.getByRole('button', { name: /vergrößern/ }));
    await screen.findByRole('dialog', { name: 'Testset Top-Trainer-Box' });
    const places = [...document.querySelectorAll('img[src*="bild-box"]')].map((image) => image.parentElement!);
    expect(places.length).toBeGreaterThan(1);
    expect(places.every((place) => place.matches('[data-product]'))).toBe(true);
  });
});

test('other languages and other print runs are told apart and show their price', async () => {
  const siblings = [
    { key: 'pokemon/japanese/testset/005', lang: 'ja', setName: 'テスト', number: '005/080' },
    { key: 'pokemon/german/promo/9', lang: 'de', setName: 'Werbekarten', number: '9' },
  ];
  const priceOf: Record<string, number> = { [siblings[0]!.key]: 777, [siblings[1]!.key]: 333 };
  setCollection([]);
  fakeServer({
    [HISTORY]: { points: [] },
    [PRINT]: ({ url }: Call) => {
      const key = new URL(url, 'http://kartei').searchParams.get('key')!;
      if (key === print.key) return { ...print, siblings };
      const price: PriceInfo = { ...normal!.price, value: priceOf[key]!, flags: key.includes('promo') ? ['old'] : [] };
      return samplePrint({ key, variants: [{ ...normal!, price }] });
    },
  });
  open();
  const japanese = await screen.findByRole('link', { name: /Japanisch/ });
  expect(japanese.getAttribute('href')).toBe(cardPath(siblings[0]!.key));
  await waitFor(() => expect(japanese.textContent).toContain('7,77\u00a0€'));
  const reprint = screen.getByRole('link', { name: /Werbekarten/ });
  await waitFor(() => expect(reprint.textContent).toContain('3,33\u00a0€'));
  expect(reprint.textContent).toContain('Älterer Preis');
  expect(japanese.textContent).not.toContain('Preis');
  expect(screen.getByRole('heading', { name: 'In anderen Sprachen' })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Weitere Ausgaben' })).toBeTruthy();
});

test('a stamp is named once, whether it is part of the label or not', async () => {
  const stamp = 'Stempel „Gym“';
  server({ ...print, variants: [normal!, { ...reverse!, label: `Holo, ${stamp}`, stamp }] });
  open();
  expect((await screen.findAllByRole('radio', { name: /Gym/ })).length).toBe(1);
  expect(screen.getByRole('radio', { name: /Gym/ }).closest('label')!.textContent!.split(stamp).length).toBe(2);
});

test('of very many variants the first ones are shown and the rest on demand', async () => {
  const user = userEvent.setup();
  const variants = Array.from({ length: 12 }, (_, i) => ({ ...normal!, key: `v${i}`, label: `Stempel ${i}` }));
  server({ ...print, variants });
  open();
  const more = await screen.findByRole('button', { name: 'Alle 12 Varianten zeigen' });
  expect(screen.getAllByRole('radio')).toHaveLength(4);
  await user.click(more);
  await user.click(screen.getByRole('radio', { name: /Stempel 11/ }));
  // The chosen one stays visible when the list is short again.
  await user.click(screen.getByRole('button', { name: 'Weniger zeigen' }));
  expect(screen.getAllByRole('radio')).toHaveLength(5);
  expect(screen.getByRole<HTMLInputElement>('radio', { name: /Stempel 11/ }).checked).toBe(true);
});

describe('the large picture', () => {
  test('is a step in the history and closes with the back gesture', async () => {
    const user = userEvent.setup();
    server();
    open();
    await user.click(await screen.findByRole('button', { name: 'Bild von Flammpfote vergrößern' }));
    expect(await screen.findByRole('dialog', { name: 'Flammpfote' })).toBeTruthy();
    expect(router.place().sheets).toHaveLength(1);
    act(() => router.closeSheet());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  });

  test('closes with Escape too', async () => {
    const user = userEvent.setup();
    server();
    open();
    await user.click(await screen.findByRole('button', { name: /vergrößern/ }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(router.place().sheets).toHaveLength(0));
  });

  test('is not offered when there is no picture', async () => {
    server(samplePrint());
    open();
    await screen.findByText('Auf der Karte');
    expect(screen.queryByRole('button', { name: /vergrößern/ })).toBe(null);
  });
});

describe('when the card cannot be shown', () => {
  test('an unknown one leads to the search', async () => {
    const user = userEvent.setup();
    setCollection([]);
    fakeServer({ [PRINT]: refusal(404, 'not-found', 'Das steht nicht im Katalog.') });
    open('pokemon/german/testset/999');
    // Nothing tells whether it was a card or a product.
    expect(await screen.findByText('Das steht nicht im Katalog')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Suchen' }));
    expect(router.place().path).toBe('/suchen');
  });

  test('without a connection it can be tried again', async () => {
    const user = userEvent.setup();
    setCollection([]);
    const offline = fakeServer({
      [PRINT]: () => {
        throw new TypeError('Failed to fetch');
      },
    });
    open();
    expect(await screen.findByText(/nicht erreichbar/, undefined, { timeout: 3000 })).toBeTruthy();
    offline.on(PRINT, print);
    await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(await screen.findByRole('heading', { name: 'Flammpfote' })).toBeTruthy();
  });

  test('one that has moved is shown with a hint, and everything uses its new key', async () => {
    const { sent } = server();
    open('pokemon/german/vorlaeufig/17');
    expect(await screen.findByText(/inzwischen unter einer neuen Adresse/)).toBeTruthy();
    expect(new URL(sent(HISTORY)[0]!.url, 'http://kartei').searchParams.get('print')).toBe(print.key);
  });
});

test.each([
  ['a search', ['search', { q: 'flamm' }], { pages: [{ prints: [print], next: null }], pageParams: [0] }],
  ['a set', ['sets', 'cards', print.set.key], [print]],
])('what %s already knows is there at once, the rest follows', async (_from, queryKey, found) => {
  let answer = (_: unknown) => {};
  setCollection([]);
  fakeServer({ [PRINT]: () => new Promise((resolve) => (answer = resolve)), [HISTORY]: { points: [] } });
  queryClient.setQueryData(queryKey, found);
  open();
  expect(screen.getByRole('heading', { name: 'Flammpfote' })).toBeTruthy();
  expect(screen.getAllByText('4,50 €').length).toBeGreaterThan(0);
  expect(screen.queryByText('Auf der Karte')).toBe(null);
  await vi.waitFor(() => answer(print));
  expect(await screen.findByText('Auf der Karte')).toBeTruthy();
});
