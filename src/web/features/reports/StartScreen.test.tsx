import { act, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { formatMoney } from '#shared/money.ts';
import { READY_REPORTS } from '#shared/report/defaults.ts';
import { runReport } from '#shared/report/run.ts';
import { sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { router } from '../../app/router.ts';
import { refusal, setCollection } from '../../testing.tsx';
import { reportPath, viewPath } from './link.ts';
import { config, fields, heading, openEvaluation, rows, saved, shownView } from './testing.tsx';
import { viewOf } from './view.ts';

const own = async () => (await screen.findByRole('heading', { name: 'Eigene' })).closest('section')!;
const namesIn = (part: HTMLElement) =>
  within(part)
    .getAllByRole('link')
    .map((link) => link.querySelector('[class*=title]')?.textContent);

const japanese = saved(1, 'Set 10', { filters: [{ field: 'lang', op: 'in', values: ['ja'] }], groupBy: ['set'] });
const reports = [japanese, saved(2, 'Ärger mit Preisen'), saved(3, 'Set 9')];

test('own reports are sorted by name and show what their cards are worth right now', async () => {
  await openEvaluation('/auswertung', { reports });
  const list = await own();
  expect(namesIn(list)).toEqual(['Ärger mit Preisen', 'Set 9', 'Set 10']);

  const { totals } = runReport(rows, japanese.config, fields);
  const line = within(list).getByRole('link', { name: /Set 10/ });
  expect(line.getAttribute('href')).toBe(viewPath(viewOf(japanese.config, 1)));
  expect(line.textContent).toContain('Sprache: Japanisch; gruppiert nach Set');
  expect(line.textContent).toContain(formatMoney(totals.value!));
  expect(line.textContent).toContain(`${totals.pieces} Karten`);
  expect(line.textContent).toContain(`${totals.withoutPrice} ohne Preis`);

  const price = { value: 7_777_700, origin: 'cardmarket' as const, day: '2026-12-29', flags: [] };
  act(() => setCollection([...rows, sampleRow({ id: 9999, lang: 'ja', quantity: 1, price })]));
  await waitFor(() => expect(line.textContent).toContain(formatMoney(totals.value! + 7_777_700)));
  act(() => setCollection([...rows, sampleProduct({ id: 9998, lang: 'ja', quantity: 2 })]));
  await waitFor(() => expect(line.textContent).toContain(`${totals.pieces + 2} Stück`));
});

test('a saved report opens under its name', async () => {
  const { user } = await openEvaluation('/auswertung', { reports });
  await user.click(within(await own()).getByRole('link', { name: /Set 10/ }));
  await heading('Set 10');
  expect(shownView()).toEqual(viewOf(japanese.config, 1));
  act(() => history.back());
  await heading('Auswertung');
});

test('offers ready reports and a new one, also when the own ones cannot be loaded', async () => {
  const { server, user } = await openEvaluation('/auswertung');
  server.on('GET /api/reports', refusal(500, 'internal', 'Fehler'));
  const ready = (await screen.findByRole('heading', { name: 'Fertige' })).closest('section')!;
  expect(namesIn(ready)).toEqual(READY_REPORTS.map(({ name }) => name));
  expect(within(ready).getAllByRole('link')[0]!.getAttribute('href')).toBe(reportPath(READY_REPORTS[0]!.config));
  await user.click(screen.getByRole('button', { name: 'Neue Auswertung' }));
  await heading('Alle Karten');
  expect(shownView().config).toEqual(config());
  expect(router.place().index).toBe(1);
});
