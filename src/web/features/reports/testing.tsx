// Shared by the tests of this folder. Not part of the app.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onTestFinished } from 'vitest';
import type { SavedReport } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { defaultConfig } from '#shared/report/defaults.ts';
import { reportFields } from '#shared/report/fields.ts';
import { SAMPLE_GAMES, sampleRows } from '#shared/report/sample.ts';
import { matchPath, router, usePlace } from '../../app/router.ts';
import { fakeServer, setCollection, show } from '../../testing.tsx';
import { readViewPath } from './link.ts';
import ReportsScreen from './ReportsScreen.tsx';

export const fields = reportFields(SAMPLE_GAMES);
export const rows = sampleRows(240);

export const config = (changes: Partial<ReportConfig> = {}): ReportConfig => ({
  ...defaultConfig('phone'),
  ...changes,
});
export const saved = (id: number, name: string, changes: Partial<ReportConfig> = {}): SavedReport => ({
  id,
  name,
  config: config(changes),
  updatedAt: '2026-12-29T12:00:00.000Z',
});

/** What is on screen follows the address, as inside the shell. */
const Evaluation = () => {
  const { path, key } = usePlace();
  const view = matchPath('/auswertung/ansicht/:view', path)?.view;
  return <ReportsScreen key={key} {...(view !== undefined && { view })} />;
};

/** The browser of the tests lets its window change size, which its types do not know. */
const setWidth = (width: number) =>
  (window as unknown as { happyDOM: { setViewport(size: object): void } }).happyDOM.setViewport({ width });

interface Setting {
  device?: 'phone' | 'desktop';
  reports?: SavedReport[];
  cards?: CollectionRow[];
}

/** Opens an address of the evaluation above its start, with a server that keeps saved reports. */
export const openEvaluation = async (path: string, { device = 'phone', reports = [], cards = rows }: Setting = {}) => {
  setWidth(device === 'phone' ? 402 : 1440);
  onTestFinished(() => setWidth(1024));
  router.tab('/auswertung');
  await waitFor(() => {
    if (router.place().path !== '/auswertung') throw new Error('not there yet');
  });
  let stored = reports;
  const idIn = (url: string) => Number(url.split('/').at(-1));
  const server = fakeServer({ 'GET /api/reports': () => stored, 'POST /api/history': { points: [] } });
  server.on('POST /api/reports', ({ body }: { body: SavedReport }) => {
    const created = { ...body, id: 90 + stored.length, updatedAt: '2026-12-29T13:00:00.000Z' };
    stored = [...stored, created];
    return created;
  });
  for (const { id } of reports) {
    server.on(`PATCH /api/reports/${id}`, ({ url, body }: { url: string; body: Partial<SavedReport> }) => {
      stored = stored.map((report) => (report.id === idIn(url) ? { ...report, ...body } : report));
      return stored.find((report) => report.id === idIn(url));
    });
    server.on(`DELETE /api/reports/${id}`, ({ url }: { url: string }) => {
      stored = stored.filter((report) => report.id !== idIn(url));
      return new Response(null, { status: 204 });
    });
  }
  setCollection(cards);
  if (path !== '/auswertung') router.push(path);
  show(<Evaluation />);
  return { server, user: userEvent.setup() };
};

export const heading = (name: string | RegExp) => screen.findByRole('heading', { name, level: 1 });
/** The settings in the current address. */
export const shownView = () => readViewPath(router.place().path)!;
