import { afterEach, beforeEach, expect, test } from 'vitest';
import { createCopies } from './copies.ts';
import { type FakeInternet, fakeInternet, sampleGame, type TestWork, testWork } from './testing.ts';

const FILE = 'https://tcgcsv.com/tcgplayer/92/groups';
const UPDATED = 'https://tcgcsv.com/last-updated.txt';

let web: FakeInternet;
let work: TestWork;
let now: Date;
beforeEach(async () => {
  web = await fakeInternet();
  now = new Date('2026-12-28T03:30:10Z');
  work = testWork(web.net, sampleGame(), () => now);
  web.pages.set(FILE, '{"results":[1]}');
  web.pages.set(UPDATED, '2026-12-27T20:05:28+0000');
});
afterEach(async () => {
  work.close();
  await web.close();
});
const read = () => createCopies(work).read(FILE);
const loaded = () => web.asked.filter((url) => url === FILE).length;

test('fetches a file at most once in 24 hours, also across restarts and jobs', async () => {
  expect(await read()).toEqual({ text: '{"results":[1]}', day: '2026-12-28' });
  web.pages.set(FILE, '{"results":[2]}');
  web.pages.set(UPDATED, '2026-12-28T20:05:28+0000');
  now = new Date('2026-12-29T02:00:00Z');
  expect(await read()).toEqual({ text: '{"results":[1]}', day: '2026-12-28' });
  now = new Date('2026-12-29T03:30:20Z');
  expect(await read()).toEqual({ text: '{"results":[2]}', day: '2026-12-29' });
  expect(loaded()).toBe(2);
});

test('does not fetch again as long as the source has nothing newer', async () => {
  await read();
  now = new Date('2026-12-30T03:30:20Z');
  expect((await read()).day).toBe('2026-12-28');
  expect(loaded()).toBe(1);
});

test('a copy from a night with the clock ahead is not kept until that day', async () => {
  now = new Date('2027-02-26T03:30:10Z');
  await read();
  now = new Date('2026-12-29T03:30:10Z');
  web.pages.set(FILE, '{"results":[2]}');
  // Whoever asks what has changed since then is told that it may be everything.
  expect(createCopies(work).stored(FILE)).toEqual({ text: '{"results":[1]}', at: new Date(0) });
  expect(await read()).toEqual({ text: '{"results":[2]}', day: '2026-12-29' });
});

test('a clock that is behind does not make every job fetch all files again', async () => {
  await read();
  now = new Date('2015-01-01T00:10:00Z');
  expect(await read()).toEqual({ text: '{"results":[1]}', day: '2026-12-28' });
  expect(loaded()).toBe(1);
});

test('waits the few seconds that are missing to a full day, so a daily run is not skipped', async () => {
  await read();
  web.pages.set(UPDATED, '2026-12-28T20:05:28+0000');
  now = new Date('2026-12-29T03:30:09.900Z');
  await read();
  expect(loaded()).toBe(2);
});

test('never keeps a damaged answer', async () => {
  web.pages.set(FILE, '{"results":[1');
  await expect(read()).rejects.toThrow('tcgcsv.com');
  web.pages.set(FILE, '{"results":[1]}');
  expect((await read()).text).toBe('{"results":[1]}');
});

test('shows an old copy without asking the source', async () => {
  const copies = createCopies(work);
  expect(copies.stored(FILE)).toBeNull();
  await copies.read(FILE);
  now = new Date('2027-02-01T00:00:00Z');
  expect(copies.stored(FILE)).toMatchObject({ text: '{"results":[1]}', at: new Date('2026-12-28T03:30:10Z') });
  expect(web.asked).toEqual([FILE]);
});

test('fetches a list that says when it changed only after that, however long ago the copy was made', async () => {
  const copies = () => createCopies(work);
  const changed = (day: string) => new Date(`${day}T15:00:00Z`);
  await copies().read(FILE, changed('2026-12-25'));
  web.pages.set(UPDATED, '2027-01-05T20:05:28+0000');
  now = new Date('2027-01-06T03:30:20Z');
  expect((await copies().read(FILE, changed('2026-12-25'))).day).toBe('2026-12-28');
  expect(web.asked).toEqual([FILE]);
  // The source mirrors the shop once a day, so what changed the day before may not have been in the copy yet.
  web.pages.set(FILE, '{"results":[2]}');
  expect((await copies().read(FILE, changed('2026-12-27'))).text).toBe('{"results":[2]}');
  now = new Date('2027-01-08T03:30:20Z');
  web.pages.set(UPDATED, '2027-01-07T20:05:28+0000');
  web.pages.set(FILE, '{"results":[3]}');
  expect((await copies().read(FILE, changed('2027-01-07'))).text).toBe('{"results":[3]}');
  expect(loaded()).toBe(3);
});

test('a copy from a night with the clock ahead is not taken for one that has every change', async () => {
  const changed = new Date('2026-12-20T15:00:00Z');
  now = new Date('2027-02-26T03:30:10Z');
  await createCopies(work).read(FILE, changed);
  now = new Date('2026-12-29T03:30:10Z');
  await createCopies(work).read(FILE, changed);
  expect(loaded()).toBe(2);
});
