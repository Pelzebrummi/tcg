import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { Status } from '#shared/api.ts';
import { openCatalogDb } from '../db/open.ts';
import { writeCatalogInfo, writePricesInfo } from '../jobs/info.ts';
import { GUEST, type TestContext, testContext, testServer } from '../testing.ts';
import { registerStatus } from './routes.ts';
import { dangerOf, mountOf, placeWarning, spaceWarning } from './storage.ts';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await testContext();
});
afterEach(() => ctx.close());
const get = async () => (await testServer(ctx, [registerStatus]).inject('/api/status')).json() as Status;
const prices = (day: string, notes: string[] = []) => {
  const cat = openCatalogDb(ctx.paths.catalogDb);
  writePricesInfo(cat, 'pokemon', { day, file: null, notes });
  cat.close();
};

describe('GET /api/status', () => {
  test('works on a new installation', async () => {
    const status = await get();
    expect(status.version).toBe('1.0.0-test');
    const nothing = { catalogDay: null, priceDay: null, notes: [] };
    expect(status.games).toEqual([
      { id: 'pokemon', prints: 6, products: 3, ...nothing },
      { id: 'cyberpunk', prints: 3, products: 1, ...nothing },
    ]);
    expect(status.recognition.state).toBe('ready');
    expect(status.backupDay).toBeNull();
    expect(status.jobs).toEqual([]);
  });

  test('shows days and notes of a game', async () => {
    prices('2026-12-29', ['Die Dollarpreise sind unvollständig: x']);
    const cat = openCatalogDb(ctx.paths.catalogDb);
    writeCatalogInfo(cat, 'pokemon', {
      version: '1',
      day: '2026-12-24',
      checked: '2026-12-29',
      notes: ['Unbekannte Edition 6899.'],
    });
    cat.close();
    writeFileSync(path.join(ctx.paths.backups, 'kartei-2026-12-28.db'), '');
    const status = await get();
    expect(status.games[0]).toMatchObject({
      catalogDay: '2026-12-24',
      priceDay: '2026-12-29',
      notes: ['Unbekannte Edition 6899.', 'Die Dollarpreise sind unvollständig: x'],
    });
    expect(status.backupDay).toBe('2026-12-28');
    expect(status.warnings.filter((text) => /Preise|Sicherung/.test(text))).toEqual([]);
  });

  test('warns when prices or backup are older than three days', async () => {
    prices('2026-12-26');
    writeFileSync(path.join(ctx.paths.backups, 'kartei-2026-12-26.db'), '');
    const relevant = async () => (await get()).warnings.filter((text) => /Preise|Sicherung/.test(text));
    expect(await relevant()).toEqual([]);
    ctx.now = () => new Date('2026-12-30T12:00:00Z');
    expect(await relevant()).toEqual([
      'Die Preise für Pokémon sind vom 26.12.2026. Seitdem ist kein Abruf gelungen.',
      'Die letzte Sicherung ist vom 26.12.2026.',
    ]);
  });

  test('warns when there was never a backup, but not in the first days', async () => {
    const relevant = async () => (await get()).warnings.filter((text) => text.includes('Sicherung'));
    expect(await relevant()).toEqual([]);
    ctx.now = () => new Date('2027-01-02T12:00:00Z');
    expect(await relevant()).toEqual(['Es gibt noch keine Sicherung.']);
  });

  test('shows the download of the recognition while it runs', async () => {
    ctx.recogniser.state = () => ({ state: 'missing', progress: null, message: null });
    const job = { id: 'assets', state: 'running', progress: 0.4, message: '120 von 300 MB' } as const;
    ctx.jobs.states = () => [{ ...job, finishedAt: null }];
    expect((await get()).recognition).toEqual({ state: 'downloading', progress: 0.4, message: '120 von 300 MB' });
  });
});

describe('POST /api/jobs/:id', () => {
  const post = (id: string, user?: typeof GUEST) =>
    testServer(ctx, [registerStatus], user).inject({ method: 'POST', url: `/api/jobs/${id}` });

  test('starts a job without waiting for it', async () => {
    ctx.jobs.run = (id) => {
      ctx.requested.push(id);
      return new Promise(() => {});
    };
    expect((await post('prices:pokemon')).statusCode).toBe(202);
    expect((await post('backup')).statusCode).toBe(202);
    expect(ctx.requested).toEqual(['prices:pokemon', 'backup']);
  });

  test('is for the administrator only and knows its jobs', async () => {
    expect((await post('backup', GUEST)).statusCode).toBe(403);
    for (const id of ['prices:nothing', 'format', 'prices', 'backup:pokemon', '__proto__']) {
      expect((await post(id)).statusCode).toBe(404);
    }
    expect(ctx.requested).toEqual([]);
  });
});

describe('storage', () => {
  const mounts = [
    'overlay / overlay rw 0 0',
    'shfs /config fuse.shfs rw,nosuid 0 0',
    '/dev/nvme0n1p1 /config/cache btrfs rw 0 0',
    'shfs /mnt/my\\040folder fuse.shfs rw 0 0',
  ].join('\n');

  test('finds the closest mount of a folder', () => {
    expect(mountOf(mounts, '/config')).toEqual({ target: '/config', type: 'fuse.shfs' });
    expect(mountOf(mounts, '/config/data')?.type).toBe('fuse.shfs');
    expect(mountOf(mounts, '/config/cache/x')?.type).toBe('btrfs');
    expect(mountOf(mounts, '/configuration')).toEqual({ target: '/', type: 'overlay' });
    expect(mountOf(mounts, '/mnt/my folder')?.type).toBe('fuse.shfs');
    expect(mountOf('', '/config')).toBeNull();
  });

  test('a folder that belongs to the container or lies in memory will take the whole collection with it', () => {
    const danger = (config: string, isContainer = true) =>
      dangerOf(`overlay / overlay rw 0 0\n${config}`, '/config', isContainer);
    expect(danger('')).toContain('Beim nächsten Update ist alles weg');
    // Unraid creates a folder it does not find, without a word and in its root file system.
    for (const type of ['rootfs', 'tmpfs', 'ramfs', 'overlay'])
      expect(danger(`none /config ${type} rw 0 0`)).toContain('Beim nächsten Neustart des Servers ist alles weg');
    for (const type of ['btrfs', 'xfs', 'zfs', 'fuse.shfs']) expect(danger(`x /config ${type} rw 0 0`)).toBeNull();
    expect(danger('', false)).toBeNull();
    expect(dangerOf('', '/config', true)).toBeNull();
  });

  test('warns about the shared file system, but not about a pool behind it', () => {
    expect(placeWarning(mounts, '/config')).toContain('/mnt/user');
    expect(placeWarning(mounts, '/config/cache')).toBeNull();
    expect(placeWarning('', 'D:/data')).toBeNull();
  });

  test('warns about little space', () => {
    expect(spaceWarning(3e9)).toBeNull();
    expect(spaceWarning(1.24e9)).toBe('Im Datenordner sind nur noch 1,2 GB frei.');
  });
});
