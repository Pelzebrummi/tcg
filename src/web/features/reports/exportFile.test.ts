import { expect, test, vi } from 'vitest';
import { defaultConfig } from '#shared/report/defaults.ts';
import { fakeServer } from '../../testing.tsx';
import { exportReport } from './exportFile.ts';

const request = { title: 'Wert: Pokémon / 日本', format: 'csv' as const, config: defaultConfig('desktop') };
const fileWith = async (headers: Record<string, string>) => {
  fakeServer({ 'POST /api/reports/export': new Response('a;b', { headers }) });
  return exportReport(request, new AbortController().signal);
};

test('the file has the name the server gave it', async () => {
  const both = `attachment; filename="Wert.csv"; filename*=UTF-8''Wert%20Pok%C3%A9mon%20%E6%97%A5%E6%9C%AC.csv`;
  expect((await fileWith({ 'content-disposition': both })).name).toBe('Wert Pokémon 日本.csv');
  expect((await fileWith({ 'content-disposition': 'attachment; filename="Meine Karten.csv"' })).name).toBe(
    'Meine Karten.csv',
  );
});

test('without a usable name it is called after the report, in a way every system accepts', async () => {
  const file = await fileWith({});
  expect(file.name).toBe('Wert Pokémon 日本.csv');
  expect(file.type).toBe('text/csv');
  expect(await file.text()).toBe('a;b');
  expect((await fileWith({ 'content-disposition': "attachment; filename*=UTF-8''%E6%97" })).name).toBe(
    'Wert Pokémon 日本.csv',
  );
});

test('the server gets the report as it is, and a cancelled request ends at once', async () => {
  const server = fakeServer({ 'POST /api/reports/export': new Response('%PDF') });
  await exportReport({ ...request, format: 'pdf' }, new AbortController().signal);
  expect(server.sent('POST /api/reports/export')[0]!.body).toEqual({ ...request, format: 'pdf' });

  const controller = new AbortController();
  vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => {
    return new Promise((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason)));
  });
  const running = exportReport(request, controller.signal);
  controller.abort();
  await expect(running).rejects.toThrow(/abort/i);
});
