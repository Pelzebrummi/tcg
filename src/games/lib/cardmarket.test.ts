import { expect, test } from 'vitest';
import { cardmarketSealed, cardmarketSingles, checkValue, inSecondColumn, sealedVersion } from './cardmarket.ts';
import { fakeSource } from './testing.ts';

const BASE = 'https://downloads.s3.cardmarket.com/productCatalog';
const LIST = `${BASE}/productList/products_singles_23.json`;
const GUIDE = `${BASE}/priceGuide/price_guide_23.json`;
const product = (idProduct: number, name: string) => ({ idProduct, name, idExpansion: 6714, idMetacard: 1 });
const load = (guide: object[], products = [product(5, 'Neon Courier')]) =>
  cardmarketSingles(fakeSource({ [LIST]: { version: 1, products }, [GUIDE]: { version: 1, priceGuides: guide } }), {
    game: 23,
    alt: '-foil',
  });

test('joins the product list with both column sets of the price file', async () => {
  const [courier, unpriced] = await load(
    [{ idProduct: 5, avg: null, low: 8.99, trend: 0, 'avg-foil': 9.2, 'low-foil': 8.99, 'trend-foil': 10.78 }],
    [product(5, 'Neon Courier'), product(6, 'Night Shift')],
  );
  expect(courier).toMatchObject({ id: 5, name: 'Neon Courier', expansion: 6714 });
  expect(courier!.plain).toEqual({ trend: null, avg7: null, avg30: null, avg: null, low: 899 });
  expect(courier!.alt).toEqual({ trend: 1078, avg7: null, avg30: null, avg: 920, low: 899 });
  expect(unpriced!.alt).toEqual({ trend: null, avg7: null, avg30: null, avg: null, low: null });
});

test('takes the column of the finish, and the other one only when just that has sales', async () => {
  const column = async (row: object, foil: boolean) =>
    inSecondColumn((await load([{ idProduct: 5, ...row }]))[0]!, foil);
  expect(await column({ trend: 0, 'trend-foil': 3 }, true)).toBe(true);
  expect(await column({ trend: 2, 'trend-foil': 3 }, true)).toBe(true);
  expect(await column({ trend: 2, 'trend-foil': 3 }, false)).toBe(false);
  expect(await column({ trend: 2, 'trend-foil': 0 }, true)).toBe(false);
  expect(await column({ trend: 0, 'trend-foil': 3 }, false)).toBe(true);
  // An asking price is not a sale, and the file repeats the foil offer in the plain column.
  expect(await column({ low: 9, trend: 0, 'low-foil': 9, 'trend-foil': 0 }, true)).toBe(true);
  expect(await column({}, true)).toBe(true);
  expect(await column({}, false)).toBe(false);
});

test('compares by sales first and by asking price only without any sale', async () => {
  const value = async (row: object) => checkValue((await load([{ idProduct: 5, ...row }]))[0]!);
  expect(await value({ trend: 2, 'trend-foil': 3 })).toBe(300);
  expect(await value({ trend: 2, 'low-foil': 900 })).toBe(200);
  expect(await value({ low: 7, 'low-foil': 9 })).toBe(900);
  expect(await value({ low: 0, trend: 0 })).toBeNull();
});

test('refuses files that are empty or have another format', async () => {
  await expect(load([{ idProduct: 5 }], [])).rejects.toThrow('Produktliste von Cardmarket');
  await expect(load([])).rejects.toThrow('Preisdatei von Cardmarket');
  const other = fakeSource({ [LIST]: { version: 2, products: [product(5, 'X')] }, [GUIDE]: { version: 2 } });
  await expect(cardmarketSingles(other, { game: 23, alt: '-foil' })).rejects.toThrow('unerwartetes Format');
});

const SEALED = `${BASE}/productList/products_nonsingles_6.json`;
const sealed = (products: object[], version = 1) =>
  cardmarketSealed(fakeSource({ [SEALED]: { version, products } }), 6);
const box = {
  ...{ idProduct: 7, name: 'Obsidian Flames Booster Box', idCategory: 53, categoryName: 'Pokémon Display' },
  ...{ idExpansion: 5320, idMetacard: 0, dateAdded: '2023-06-01 10:00:00' },
};

test('lists the sealed products with their kind, without coins, lots and sets of singles', async () => {
  const products = await sealed([
    box,
    { ...box, idProduct: 8, name: 'Shao Tong Yen ""Lost Box  Kyogre"" Deck', categoryName: 'Pokémon Theme Decks' },
    { ...box, idProduct: 9, name: 'Pikachu Coin', categoryName: 'Pokémon Coins' },
  ]);
  expect(products).toEqual([
    { id: 7, name: 'Obsidian Flames Booster Box', type: 'display', expansion: 5320 },
    { id: 8, name: 'Shao Tong Yen "Lost Box Kyogre" Deck', type: 'deck', expansion: 5320 },
  ]);
  await expect(sealed([])).rejects.toThrow('Die Liste der versiegelten Produkte von Cardmarket ist leer.');
  await expect(sealed([box], 2)).rejects.toThrow('unerwartetes Format');
});

test('the version of the sealed products changes with every product, name and set, but not with their order', async () => {
  const version = async (...products: object[]) => sealedVersion(await sealed(products));
  const other = { ...box, idProduct: 8 };
  const now = await version(box, other);
  expect(await version(other, box)).toBe(now);
  expect(await version({ ...box, dateAdded: '2027-01-02 00:00:00' }, other)).toBe(now);
  for (const changed of [{ name: 'Obsidian Flames Display' }, { idExpansion: 1 }, { categoryName: 'Pokémon Tins' }])
    expect(await version({ ...box, ...changed }, other)).not.toBe(now);
  expect(await version(box)).not.toBe(now);
});
