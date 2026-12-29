import { afterEach, beforeEach, expect, test } from 'vitest';
import { type FakeInternet, fakeInternet, sampleGame, type TestWork, testWork } from '../jobs/testing.ts';
import { dollarsPerEuro, ECB_URL } from './ecb.ts';

const ecbXml = (day: string, usd: string) =>
  `<?xml version="1.0"?><gesmes:Envelope><Cube><Cube time='${day}'><Cube currency='USD' rate='${usd}'/><Cube currency='JPY' rate='157.2'/></Cube></Cube></gesmes:Envelope>`;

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

test('stores the rate under its own day', async () => {
  web.pages.set(ECB_URL, ecbXml('2026-12-28', '1.0677'));
  expect(await dollarsPerEuro(work)).toBe(1.0677);
  expect(work.db.prepare('SELECT * FROM rate').all()).toEqual([{ day: '2026-12-28', usd: 1.0677 }]);
});

test('falls back to the latest known rate when the source is down or sends nonsense', async () => {
  const add = work.db.prepare('INSERT INTO rate VALUES (?, ?)');
  add.run('2026-12-23', 1.07);
  add.run('2026-12-24', 1.08);
  expect(await dollarsPerEuro(work)).toBe(1.08);
  web.pages.set(ECB_URL, '<html>Wartung</html>');
  expect(await dollarsPerEuro(work)).toBe(1.08);
  web.pages.set(ECB_URL, ecbXml('2026-12-28', '0'));
  expect(await dollarsPerEuro(work)).toBe(1.08);
});

test('says so when no rate was ever known', async () => {
  await expect(dollarsPerEuro(work)).rejects.toThrow('Wechselkurs');
});
