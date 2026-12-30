import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import type { SavedReport } from '#shared/api.ts';
import { defaultConfig } from '#shared/report/defaults.ts';
import { queryClient, reportsQuery } from '../../app/queries.ts';
import { fakeServer, refusal, show } from '../../testing.tsx';
import { dismissToast } from '../../ui/Toaster.tsx';
import { byName, createReport, overwriteReport, removeReport, renameReport } from './savedReports.ts';

const config = defaultConfig('phone');
const report = (id: number, name: string): SavedReport => ({ id, name, config });
const [old, sale] = [report(1, 'Alte Karten'), report(2, 'Verkaufen')];
const known = () => queryClient.getQueryData(reportsQuery.queryKey)?.map(({ id, name }) => `${id} ${name}`);

/** A server that keeps reports as the real one does. */
const serverWith = (...stored: SavedReport[]) => {
  let reports = stored;
  const server = fakeServer({
    'GET /api/reports': () => reports,
    'POST /api/reports': ({ body }: { body: object }) => {
      const created = { ...report(9, ''), ...body };
      reports = [...reports, created];
      return created;
    },
    'PATCH /api/reports/2': ({ body }: { body: object }) => {
      reports = reports.map((entry) => (entry.id === 2 ? { ...entry, ...body } : entry));
      return reports.find(({ id }) => id === 2);
    },
    'DELETE /api/reports/1': () => {
      reports = reports.filter(({ id }) => id !== 1);
      return new Response(null, { status: 204 });
    },
  });
  queryClient.setQueryData(reportsQuery.queryKey, stored);
  return server;
};
const undo = async () => userEvent.click(await screen.findByRole('button', { name: 'Rückgängig' }));

beforeEach(dismissToast);

test('own reports are in the order in which one looks for them', () => {
  const names = ['Set 10', 'Zuletzt', 'set 9', 'Übersicht', 'Verkaufen'];
  expect(byName(names.map((name, id) => report(id, name))).map(({ name }) => name)).toEqual([
    'set 9',
    'Set 10',
    'Übersicht',
    'Verkaufen',
    'Zuletzt',
  ]);
});

test('every change is visible at once and can be taken back', async () => {
  const server = serverWith(old, sale);
  show(null);
  await createReport({ name: 'Neu', config });
  expect(known()).toEqual(['1 Alte Karten', '2 Verkaufen', '9 Neu']);

  await renameReport(sale, 'Tauschen');
  expect(known()).toEqual(['1 Alte Karten', '2 Tauschen', '9 Neu']);
  await undo();
  await waitFor(() => expect(known()).toContain('2 Verkaufen'));

  const changed = { ...config, groupBy: ['set'] };
  await overwriteReport(sale, changed);
  await undo();
  await waitFor(() => expect(server.sent('PATCH /api/reports/2')).toHaveLength(4));
  expect(server.sent('PATCH /api/reports/2').map(({ body }) => body)).toEqual([
    { name: 'Tauschen' },
    { name: 'Verkaufen' },
    { config: changed, before: config },
    { config, before: changed },
  ]);

  await removeReport(old);
  expect(known()).not.toContain('1 Alte Karten');
  await undo();
  await waitFor(() => expect(known()).toContain('9 Alte Karten'));
});

test('a new report whose answer got lost is stored once, however often it is sent', async () => {
  const server = serverWith(old);
  const store = fetch;
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    const answer = await store(path, init);
    if (init.method !== 'POST') return answer;
    vi.stubGlobal('fetch', store);
    throw new TypeError('Load failed');
  });
  await expect(createReport({ name: 'Neu', config })).rejects.toThrow('nicht erreichbar');
  expect(await createReport({ name: 'Neu', config })).toEqual(report(9, 'Neu'));
  expect(server.sent('POST /api/reports')).toHaveLength(1);
  expect(known()).toEqual(['1 Alte Karten', '9 Neu']);
});

test('a refused change leaves everything as it was', async () => {
  serverWith(old, sale).on('DELETE /api/reports/1', refusal(500, 'broken', 'Der Server hat sich verschluckt.'));
  await expect(removeReport(old)).rejects.toThrow('Der Server hat sich verschluckt.');
  expect(known()).toEqual(['1 Alte Karten', '2 Verkaufen']);
});
