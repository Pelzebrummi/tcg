import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { importCatalog, priceKey } from '../db/catalog-writer.ts';
import { pokemonProducts, pokemonSample } from '../testing.ts';
import { createSourceIo } from './source-io.ts';
import { type FakeInternet, fakeInternet, sampleGame, type TestWork, testWork } from './testing.ts';

const URL_ = 'https://example.org/data.zip';
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

let web: FakeInternet;
let work: TestWork;
beforeEach(async () => {
  web = await fakeInternet();
  work = testWork(web.net, sampleGame());
});
afterEach(async () => {
  work.close();
  await web.close();
});

test('reads text and JSON, and explains an answer that is not JSON', async () => {
  const io = createSourceIo(work);
  web.pages.set(URL_, '{"a":1}');
  expect(await io.text(URL_)).toBe('{"a":1}');
  expect(await io.json(URL_)).toEqual({ a: 1 });
  web.pages.set(URL_, '<html>');
  await expect(io.json(URL_)).rejects.toThrow('Die Antwort von example.org ist unlesbar.');
});

test('downloads into the folder of the game, and not again while the checksum fits', async () => {
  const io = createSourceIo(work);
  web.pages.set(URL_, 'content');
  const file = await io.download(URL_, 'data.zip', { sha256: sha256('content') });
  expect(file.startsWith(work.dir)).toBe(true);
  expect(readFileSync(file, 'utf8')).toBe('content');
  await io.download(URL_, 'data.zip', { sha256: sha256('content') });
  expect(web.asked).toHaveLength(1);
  writeFileSync(file, 'damaged');
  await io.download(URL_, 'data.zip', { sha256: sha256('content') });
  expect(readFileSync(file, 'utf8')).toBe('content');
  // The bar moves on during the longest wait of a new installation, up to the point where the import goes on.
  expect(work.progress.at(-1)).toEqual([0.1, 'Herunterladen: 0 von 0 MB']);
});

test('goes through the daily copies for tcgcsv.com', async () => {
  const io = createSourceIo(work);
  web.pages.set('https://tcgcsv.com/tcgplayer/92/groups', '{"results":[]}');
  await io.json('https://tcgcsv.com/tcgplayer/92/groups');
  await io.json('https://tcgcsv.com/tcgplayer/92/groups');
  expect(web.asked).toHaveLength(1);
  expect(existsSync(work.dir)).toBe(true);
});

test('gives the previous prices also while the import has already emptied the tables', async () => {
  await importCatalog(work.db, 'pokemon', 1, pokemonSample);
  const io = createSourceIo(work);
  let refs: ReturnType<typeof io.previousPrices> | undefined;
  await importCatalog(work.db, 'pokemon', 1, async (out) => {
    refs = io.previousPrices();
    await pokemonSample(out);
  });
  expect(refs?.get(priceKey('pokemon/german/perfect-order/012', 'holo'))).toEqual({
    cardmarket: { product: 1012, alt: false },
  });
});

test('gives only the previous prices of the part that was asked for', async () => {
  await importCatalog(work.db, 'pokemon', 1, async (out) => {
    await pokemonSample(out);
    await pokemonProducts(out);
  });
  const io = createSourceIo(work);
  const products = [...io.previousPrices('pokemon/products/').keys()];
  expect(products).toContain(priceKey('pokemon/products/5001/de', 'product'));
  expect(products.filter((key) => !key.startsWith('pokemon/products/'))).toEqual([]);
  expect(io.previousPrices().size).toBeGreaterThan(products.length);
});
