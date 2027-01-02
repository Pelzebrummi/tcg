import { expect, test, vi } from 'vitest';
import { SourceError } from '#server/net.ts';
import { tcgcsvClient } from './tcgcsv.ts';
import { fakeSource } from './testing.ts';

const URL = 'https://tcgcsv.com/tcgplayer/92';
const envelope = (results: unknown[]) => ({ totalItems: results.length, success: true, errors: [], results });

test('lists groups and does not take the build time for a release day', async () => {
  const client = tcgcsvClient(
    fakeSource({
      'https://tcgcsv.com/last-updated.txt': '2026-12-28T20:05:28+0000\n',
      [`${URL}/groups`]: envelope([
        {
          ...{ groupId: 1, name: 'Night Market', abbreviation: 'NM01', publishedOn: '2026-09-10T00:00:00' },
          modifiedOn: '2026-12-22T15:04:05.667',
        },
        { groupId: 2, name: 'Undated', abbreviation: '', publishedOn: '2026-12-28T20:05:28.123' },
        { groupId: 3, name: 'Without any date', abbreviation: null },
      ]),
    }),
    92,
  );
  expect(await client.version()).toBe('2026-12-28T20:05:28+0000');
  expect(await client.groups()).toEqual([
    {
      ...{ id: 1, name: 'Night Market', code: 'NM01', released: '2026-09-10' },
      changed: new Date('2026-12-22T15:04:05.667Z'),
    },
    { id: 2, name: 'Undated', code: null, released: null, changed: null },
    { id: 3, name: 'Without any date', code: null, released: null, changed: null },
  ]);
});

test('joins products with their attributes and prices', async () => {
  const client = tcgcsvClient(
    fakeSource({
      [`${URL}/1/products`]: envelope([
        {
          productId: 11,
          name: 'Neon Courier (Epic)',
          imageCount: 1,
          extendedData: [
            { name: 'Number', displayName: 'Number', value: 'B011' },
            { name: 'Rarity', displayName: 'Rarity', value: 'E' },
          ],
        },
        { productId: 12, name: 'Booster Box', imageCount: 0, extendedData: [] },
      ]),
      [`${URL}/1/prices`]: envelope([
        { productId: 11, lowPrice: 1, marketPrice: 12.68, subTypeName: 'Foil' },
        { productId: 11, lowPrice: 1, marketPrice: null, subTypeName: 'Normal' },
      ]),
    }),
    92,
  );
  const [courier, box] = await client.products(1);
  expect(courier).toMatchObject({ id: 11, name: 'Neon Courier (Epic)', hasImage: true });
  expect(courier!.attributes.get('Number')).toBe('B011');
  expect(courier!.finishes).toEqual([
    { sub: 'Foil', usd: 1268 },
    { sub: 'Normal', usd: null },
  ]);
  expect(box).toMatchObject({ id: 12, hasImage: false, finishes: [] });
});

test('lists what a group sells without prices, and says when that last changed', async () => {
  const source = fakeSource({
    [`${URL}/1/products`]: envelope([{ productId: 12, name: 'Booster Box', imageCount: 1, extendedData: [] }]),
  });
  const json = vi.spyOn(source, 'json');
  const changed = new Date('2026-12-22T15:04:05Z');
  const group = { id: 1, name: 'Night Market', code: null, released: null, changed };
  expect(await tcgcsvClient(source, 92).items(group)).toEqual([
    { id: 12, name: 'Booster Box', hasImage: true, attributes: new Map() },
  ]);
  expect(json.mock.calls).toEqual([[`${URL}/1/products`, changed]]);
});

test('a group without a list of its own sells nothing, but any other failure is one', async () => {
  const group = { id: 1, name: 'Night Market', code: null, released: null, changed: null };
  const source = fakeSource({});
  expect(await tcgcsvClient(source, 92).items(group)).toEqual([]);
  vi.spyOn(source, 'json').mockRejectedValue(new SourceError('tcgcsv.com antwortet mit Fehler 503.', 503));
  await expect(tcgcsvClient(source, 92).items(group)).rejects.toThrow('503');
});

test('fails instead of delivering half of a group', async () => {
  const broken = tcgcsvClient(fakeSource({ [`${URL}/groups`]: { success: false, errors: ['x'], results: [] } }), 92);
  await expect(broken.groups()).rejects.toThrow('unvollständige Antwort');
  const odd = tcgcsvClient(fakeSource({ [`${URL}/groups`]: '<html>' }), 92);
  await expect(odd.groups()).rejects.toThrow('unvollständige Antwort');
  const missing = tcgcsvClient(fakeSource({ [`${URL}/1/products`]: envelope([]) }), 92);
  await expect(missing.products(1)).rejects.toThrow('404');
});
