import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { JobState } from '#shared/api.ts';
import { addDays, berlinTime, type Day, dayNumber } from '#shared/days.ts';
import { snapshotDay } from '../collection/snapshot.ts';
import { openCatalogDb } from '../db/open.ts';
import { pruneImages } from '../images/cache.ts';
import { OWNER, type TestContext, testContext } from '../testing.ts';
import { readCatalogInfo, readPricesInfo, writeCatalogInfo, writePricesInfo } from './info.ts';
import { startSchedule } from './schedule.ts';
import { sampleGame } from './testing.ts';
import type { JobId } from './types.ts';

vi.mock('../collection/snapshot.ts', () => ({ snapshotDay: vi.fn() }));
vi.mock('../images/cache.ts', () => ({ pruneImages: vi.fn(async () => {}) }));
const snapshot = vi.mocked(snapshotDay);
const prune = vi.mocked(pruneImages);

const HOUR = 3_600_000;

let ctx: TestContext;
let stop: () => void = () => {};
/** Requested jobs with the time in Berlin, for example "04:30 backup". */
let log: string[];
/** What a job does. The default is the source having today's file after 02:45. */
let outcome: (id: JobId, now: Date) => 'done' | 'failed' | Day;
const last = new Map<JobId, JobState['state']>();

const clock = (now: Date) => {
  const { hour, minute } = berlinTime(now);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};
const setPrices = (day: Day) => {
  const cat = openCatalogDb(ctx.paths.catalogDb);
  writePricesInfo(cat, 'pokemon', { day, file: null, notes: [] });
  cat.close();
};
const setCatalog = (day: Day, version = '1/v1') => {
  const cat = openCatalogDb(ctx.paths.catalogDb);
  writeCatalogInfo(cat, 'pokemon', { version, day, checked: day, notes: [] });
  cat.close();
};
const setBackup = (day: Day) => writeFileSync(path.join(ctx.paths.backups, `kartei-${day}.db`), '');

/** The collection was recorded up to this day. */
const record = (day: Day) => {
  const { db } = ctx;
  db.prepare(
    `INSERT INTO main.entry (user_id, game, print_key, variant_key, lang, condition, quantity, facts, added_at, updated_at)
     VALUES (?, 'pokemon', 'x', 'holo', 'de', 'NM', 1, '{}', '', '')`,
  ).run(OWNER.id);
  db.prepare('INSERT INTO main.entry_day SELECT id, ?, 1, 100 FROM main.entry').run(dayNumber(day));
};

const begin = (at: string) => {
  vi.setSystemTime(new Date(at));
  stop = startSchedule(ctx);
};
const pass = async (hours: number) => {
  await vi.advanceTimersByTimeAsync(hours * HOUR);
};
/** Everything is as it should be on that day. */
const settled = (day: Day) => {
  setPrices(day);
  setCatalog(day);
  setBackup(day);
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  log = [];
  last.clear();
  snapshot.mockReset();
  prune.mockClear();
  outcome = () => 'done';
  ctx = await testContext({
    games: [sampleGame({ prices: { cardmarket: { game: 6, alt: '-holo' }, tcgplayer: null } })],
    now: () => new Date(),
  });
  ctx.jobs = {
    run: async (id) => {
      const now = new Date();
      log.push(`${clock(now)} ${id}`);
      const result = outcome(id, now);
      last.set(id, result === 'failed' ? 'failed' : 'done');
      if (result === 'failed') return { ok: false, message: 'Fehler' };
      if (id === 'prices:pokemon') setPrices(result === 'done' ? berlinTime(now).day : result);
      if (id === 'catalog:pokemon') setCatalog(berlinTime(now).day);
      if (id === 'backup') setBackup(berlinTime(now).day);
      return { ok: true, message: '' };
    },
    states: () => [...last].map(([id, state]) => ({ id, state, progress: null, message: null, finishedAt: null })),
    stop: async () => {},
  };
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  ctx.close();
});

describe('at start', () => {
  test('fetches everything that is missing, first what is needed to look for cards, then what they are worth', () => {
    ctx.games = ['pokemon', 'chess'].map((id) =>
      sampleGame({
        meta: { ...sampleGame().meta, id },
        prices: { cardmarket: { game: 6, alt: '-holo' }, tcgplayer: null },
      }),
    );
    begin('2026-12-29T14:00:00Z');
    expect(log).toEqual([
      '15:00 catalog:pokemon',
      '15:00 catalog:chess',
      '15:00 prices:pokemon',
      '15:00 prices:chess',
      '15:00 assets',
      '15:00 backup',
    ]);
  });

  test('only looks after the recognition when everything else is there', () => {
    settled('2026-12-29');
    begin('2026-12-29T14:00:00Z');
    expect(log).toEqual(['15:00 assets']);
  });

  test('imports the catalogue again when an update of the app makes something else of it', () => {
    settled('2026-12-29');
    const { catalog } = ctx.games[0]!;
    ctx.games = [sampleGame({ catalog: { ...catalog, revision: 2 } })];
    begin('2026-12-29T14:00:00Z');
    expect(log).toEqual(['15:00 catalog:pokemon', '15:00 assets']);
  });

  test('before 04:30 yesterday’s run counts, not today’s', () => {
    settled('2026-12-28');
    begin('2026-12-29T01:00:00Z');
    expect(log).toEqual(['02:00 assets']);
  });

  test('makes up for a run missed without power', () => {
    settled('2026-12-26');
    begin('2026-12-29T01:00:00Z');
    expect(log).toEqual(['02:00 prices:pokemon', '02:00 assets', '02:00 backup']);
  });

  test('tries again soon when the network is not there yet, but not for ever', async () => {
    outcome = () => 'failed';
    begin('2026-12-29T14:00:00Z');
    await pass(12);
    expect(log.filter((line) => line.endsWith('prices:pokemon'))).toEqual(
      ['15:00', '15:15', '16:00', '18:00'].map((time) => `${time} prices:pokemon`),
    );
    expect(log.filter((line) => line.endsWith('assets'))).toHaveLength(4);
  });

  test('the folder of the backups may be gone, and a day in the future does not count', () => {
    settled('2026-12-28');
    setBackup('2031-01-01');
    begin('2026-12-29T14:00:00Z');
    expect(log).toEqual(['15:00 prices:pokemon', '15:00 assets', '15:00 backup']);
    stop();
    log = [];
    rmSync(ctx.paths.backups, { recursive: true });
    outcome = () => 'failed';
    begin('2026-12-29T15:00:00Z');
    expect(log).toEqual(['16:00 assets', '16:00 backup']);
  });

  test('nothing counts that was noted while the clock was ahead', () => {
    settled('2027-02-28');
    begin('2026-12-29T14:00:00Z');
    expect(log).toEqual(['15:00 prices:pokemon', '15:00 assets', '15:00 backup', '15:00 catalog:pokemon']);
  });

  test('skips prices of games without a source', () => {
    ctx.games = [sampleGame()];
    begin('2026-12-29T14:00:00Z');
    expect(log).not.toContain('15:00 prices:pokemon');
  });
});

describe('every day', () => {
  test('runs once at 04:30 with prices, backup and picture cache', async () => {
    settled('2026-12-28');
    begin('2026-12-28T12:00:30Z');
    log.length = 0;
    prune.mockClear();
    await pass(24);
    expect(log).toEqual(['04:30 prices:pokemon', '04:30 backup']);
    expect(prune).toHaveBeenCalledTimes(1);
    expect(prune).toHaveBeenCalledWith(ctx.paths.images, 4 * 1024 ** 3);
  });

  test('looks for a new catalogue once a week', async () => {
    settled('2026-12-22');
    setPrices('2026-12-28');
    setBackup('2026-12-28');
    begin('2026-12-28T12:00:00Z');
    log.length = 0;
    await pass(6 * 24);
    expect(log.filter((line) => line.endsWith('catalog:pokemon'))).toEqual(['04:30 catalog:pokemon']);
    expect(readCatalogInfo(ctx.db, 'pokemon')?.checked).toBe('2026-12-29');
  });

  test('fetches what a catalogue lacks the next day, and not before', async () => {
    settled('2026-12-28');
    setCatalog('2026-12-28', '1/');
    begin('2026-12-28T05:00:00Z');
    log.length = 0;
    await pass(3 * 24);
    expect(log.filter((line) => line.endsWith('catalog:pokemon'))).toEqual(['04:30 catalog:pokemon']);
    expect(readCatalogInfo(ctx.db, 'pokemon')?.checked).toBe('2026-12-29');
  });

  test('asks again at the agreed times while Cardmarket’s file is from yesterday', async () => {
    settled('2026-12-28');
    begin('2026-12-28T12:00:00Z');
    log.length = 0;
    outcome = (id, now) => (id === 'prices:pokemon' && now < new Date('2026-12-29T08:00:00Z') ? '2026-12-28' : 'done');
    await pass(24);
    expect(log.filter((line) => line.includes('prices'))).toEqual([
      '04:30 prices:pokemon',
      '05:30 prices:pokemon',
      '07:30 prices:pokemon',
      '09:30 prices:pokemon',
    ]);
    expect(log.filter((line) => line.includes('backup'))).toHaveLength(1);
    expect(readPricesInfo(ctx.db, 'pokemon')?.day).toBe('2026-12-29');
  });

  test('asks again after a failure, for the last time at 12:30', async () => {
    settled('2026-12-28');
    begin('2026-12-28T12:00:00Z');
    log.length = 0;
    outcome = (id) => (id === 'prices:pokemon' ? 'failed' : 'done');
    await pass(30);
    expect(log.filter((line) => line.includes('prices')).map((line) => line.slice(0, 5))).toEqual([
      '04:30',
      '05:30',
      '07:30',
      '09:30',
      '12:30',
    ]);
  });

  test('writes the values of a day even when no price job succeeds, once', async () => {
    settled('2026-12-28');
    outcome = () => 'failed';
    begin('2026-12-28T12:00:00Z');
    await pass(48);
    expect(snapshot.mock.calls.map(([, day]) => day)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30']);
  });

  test('survives errors of others', async () => {
    settled('2026-12-28');
    snapshot.mockImplementation(() => {
      throw new Error('broken on purpose');
    });
    prune.mockRejectedValueOnce(new Error('broken on purpose'));
    begin('2026-12-28T12:00:00Z');
    await pass(24);
    expect(log).toContain('04:30 prices:pokemon');
  });

  test('ends with stop', async () => {
    settled('2026-12-28');
    begin('2026-12-28T12:00:00Z');
    stop();
    log.length = 0;
    await pass(24);
    expect(log).toEqual([]);
  });
});

describe('changes of the clock', () => {
  test.each([
    ['2027-03-28', '2027-03-28T02:30:00.000Z'],
    ['2026-10-25', '2026-10-25T03:30:00.000Z'],
  ])('on %s the run is at 04:30 in Berlin, exactly once', async (day, expected) => {
    const before = addDays(day, -1);
    settled(before);
    const times: string[] = [];
    outcome = (id, now) => {
      if (id === 'prices:pokemon') times.push(now.toISOString());
      return 'done';
    };
    begin(`${before}T12:00:00Z`);
    await pass(40);
    const next = `${addDays(day, 1)}T${day === '2027-03-28' ? '02' : '03'}:30:00.000Z`;
    expect(times).toEqual([expected, next]);
  });

  test('one that is behind right after a start does not write past days anew', async () => {
    settled('2027-01-10');
    record('2027-01-10');
    begin('2027-01-05T12:00:00Z');
    await pass(0.1);
    expect(log).toEqual([]);
    expect(snapshot).not.toHaveBeenCalled();
    vi.setSystemTime(new Date('2027-01-10T12:00:00Z'));
    await pass(0.1);
    expect(snapshot.mock.calls.map(([, day]) => day)).toEqual(['2027-01-10']);
  });

  test('one that is ahead at the start and set right after it holds nothing up', async () => {
    settled('2027-01-05');
    begin('2027-03-11T12:00:00Z');
    record('2027-03-11');
    await pass(0.05);
    log = [];
    vi.setSystemTime(new Date('2027-01-06T12:00:00Z'));
    await pass(0.05);
    expect(log).toEqual(['13:01 prices:pokemon', '13:01 backup', '13:01 catalog:pokemon']);
    expect(snapshot.mock.calls.map(([, day]) => day)).toEqual(['2027-03-11', '2027-01-06']);
  });

  test('one that stays behind is right, because it was ahead before', async () => {
    settled('2027-01-05');
    record('2027-03-11');
    begin('2027-01-05T12:00:00Z');
    await pass(0.5);
    expect(snapshot.mock.calls.map(([, day]) => day)).toEqual(['2027-01-05']);
  });
});
