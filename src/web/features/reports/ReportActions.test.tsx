import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { runReport } from '#shared/report/run.ts';
import { queryClient, reportsQuery } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { refusal } from '../../testing.tsx';
import { reportPath, viewPath } from './link.ts';
import { config, fields, heading, openEvaluation, rows, saved, shownView } from './testing.tsx';
import { openGroup, viewOf } from './view.ts';

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const pdf = () =>
  new Response('%PDF', { headers: { 'content-disposition': "attachment; filename*=UTF-8''Wert%20nach%20Set.pdf" } });

/** Names of the files that were downloaded. */
const watchDownloads = () => {
  const names: string[] = [];
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
  onTestFinished(() => void vi.restoreAllMocks());
  return names;
};

describe('a report as a file', () => {
  const settings = config({
    search: 'a',
    filters: [{ field: 'lang', op: 'in', values: ['ja', 'de'] }],
    groupBy: ['game', 'set'],
    columns: ['name', 'set', 'number', 'value'],
  });

  test('contains exactly what is on screen, also after a change and inside a group', async () => {
    const names = watchDownloads();
    const { server, user } = await openEvaluation(reportPath(settings), { device: 'desktop' });
    server.on('POST /api/reports/export', pdf);
    await user.click(await button('Spiel'));
    await user.click(await button('Als PDF'));
    await waitFor(() => expect(names).toEqual(['Wert nach Set.pdf']));
    const sorted = { ...settings, sort: [{ field: 'game', dir: 'asc' as const }] };
    expect(server.sent('POST /api/reports/export')[0]!.body).toEqual({
      title: 'Auswertung',
      format: 'pdf',
      config: sorted,
    });

    const [group] = runReport(rows, sorted, fields).groups;
    await user.click(await button(group!.label));
    await heading(group!.label);
    await user.click(await button('Als CSV'));
    await waitFor(() => expect(names).toHaveLength(2));
    expect(server.sent('POST /api/reports/export')[1]!.body).toEqual({
      title: `Sprache: Japanisch, Deutsch (${group!.label})`,
      format: 'csv',
      config: openGroup(viewOf(sorted), group!, '').config,
    });
  });

  describe('on the phone', () => {
    const share = vi.fn(async (_: ShareData) => {});
    beforeEach(() => {
      share.mockClear();
      const original = window.matchMedia;
      vi.stubGlobal('matchMedia', (query: string) =>
        query.includes('coarse') ? { matches: true } : original.call(window, query),
      );
      Object.assign(navigator, { share, canShare: () => true });
      onTestFinished(() => {
        vi.unstubAllGlobals();
        Object.assign(navigator, { share: undefined, canShare: undefined });
      });
    });

    test('is prepared first and goes to the share sheet with a fresh tap', async () => {
      const { server, user } = await openEvaluation(reportPath(settings));
      let answer = (_: Response) => {};
      server.on('POST /api/reports/export', () => new Promise<Response>((resolve) => (answer = resolve)));
      await user.click(await button('Speichern und teilen'));
      await user.click(await button(/Als PDF/));
      expect((await button('Wird erstellt …')).hasAttribute('disabled')).toBe(true);
      expect(server.sent('POST /api/reports/export')[0]!.body).toMatchObject({ format: 'pdf', config: settings });
      act(() => answer(pdf()));
      const ready = await button('Teilen');
      expect(share).not.toHaveBeenCalled();
      await user.click(ready);
      expect(share.mock.calls[0]![0].files!.map(({ name, type }) => [name, type])).toEqual([
        ['Wert nach Set.pdf', 'application/pdf'],
      ]);
      await waitFor(() => expect(router.place().sheets).toHaveLength(0));
    });

    test('is downloaded where sharing does not exist, because the address has no HTTPS', async () => {
      Object.assign(navigator, { share: undefined, canShare: undefined });
      const names = watchDownloads();
      const { server, user } = await openEvaluation(reportPath(settings));
      server.on('POST /api/reports/export', pdf);
      await user.click(await button('Speichern und teilen'));
      await user.click(await button(/Als PDF/));
      await user.click(await button('Herunterladen'));
      expect(names).toEqual(['Wert nach Set.pdf']);
    });

    test('can be tried again after a failure', async () => {
      const { server, user } = await openEvaluation(reportPath(settings));
      server.on('POST /api/reports/export', refusal(500, 'broken', 'Das PDF ließ sich nicht erstellen.'));
      await user.click(await button('Speichern und teilen'));
      await user.click(await button(/Als CSV/));
      await screen.findByText('Das PDF ließ sich nicht erstellen.');
      server.on('POST /api/reports/export', pdf);
      await user.click(await button('Erneut versuchen'));
      await button('Teilen');
    });
  });

  test.each(['phone', 'desktop'] as const)('ends the work on the server when it is cancelled: %s', async (device) => {
    const names = watchDownloads();
    const { user } = await openEvaluation(reportPath(settings), { device });
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => {
      signals.push(signal!);
      return new Promise((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason)));
    });
    if (device === 'phone') await user.click(await button('Speichern und teilen'));
    await user.click(await button(/Als PDF/));
    await waitFor(() => expect(signals).toHaveLength(1));
    await user.click(await button('Abbrechen'));
    await waitFor(() => expect(signals[0]!.aborted).toBe(true));
    expect(await button(/Als PDF/)).toBeTruthy();
    expect(screen.queryByRole('alert')?.textContent ?? '').toBe('');
    expect(names).toEqual([]);
  });
});

describe('own reports', () => {
  const report = saved(1, 'Meine Karten', { groupBy: ['set'], columns: ['name', 'value'] });
  const path = viewPath(viewOf(report.config, 1));

  test('a report gets a name and has it from then on', async () => {
    const { server, user } = await openEvaluation(reportPath(report.config), { reports: [saved(2, 'Alt')] });
    await user.click(await button('Speichern'));
    const name = await screen.findByLabelText('Name');
    expect((name as HTMLInputElement).value).toBe('Wert nach Set');
    await user.clear(name);
    await user.type(name, ' Alt ');
    await screen.findByText('So heißt schon eine deiner Auswertungen.');
    await user.clear(name);
    await user.type(name, 'Meine Sets{Enter}');
    await heading('Meine Sets');
    expect(server.sent('POST /api/reports')[0]!.body).toEqual({ name: 'Meine Sets', config: report.config });
    expect(shownView()).toEqual(viewOf(report.config, 91));
    await waitFor(() => expect(router.place().sheets).toHaveLength(0));
    expect(shownView().saved).toBe(91);
  });

  test('on the phone, too, only a changed report shows that it can be saved, and none of its groups', async () => {
    const { server, user } = await openEvaluation(path, { reports: [report] });
    const save = () => screen.queryByRole('button', { name: 'Speichern' });
    await button('Speichern und teilen');
    expect(save()).toBe(null);
    const changed = viewOf({ ...report.config, groupBy: ['lang'] }, 1);
    act(() => router.rename(viewPath(changed)));
    await heading('Meine Karten (geändert)');
    await user.click(save()!);
    await heading('Meine Karten');
    expect(server.sent('PATCH /api/reports/1')[0]!.body.config).toEqual(changed.config);
    expect(save()).toBe(null);
    const [group] = runReport(rows, changed.config, fields).groups;
    act(() => router.push(viewPath(openGroup(changed, group!, 'Meine Karten'))));
    await heading(group!.label);
    expect(save()).toBe(null);
  });

  test('changes are marked and overwrite the report on demand', async () => {
    const { server, user } = await openEvaluation(path, { device: 'desktop', reports: [report] });
    await heading('Meine Karten');
    expect(screen.queryByRole('button', { name: 'Speichern' })).toBe(null);
    const table = within(await screen.findByRole('table'));
    await user.click(table.getByRole('button', { name: 'Set' }));
    await heading('Meine Karten (geändert)');
    await user.click(await button('Speichern'));
    await heading('Meine Karten');
    const change = { config: { ...report.config, sort: [{ field: 'set', dir: 'asc' }] }, before: report.config };
    expect(server.sent('PATCH /api/reports/1').map(({ body }) => body)).toEqual([change]);
    await user.click(await button('Rückgängig'));
    await heading('Meine Karten (geändert)');
  });

  describe('changed on another device in the meantime', () => {
    const newer = { ...report, config: { ...report.config, groupBy: ['lang'] } };
    const arrive = () => act(() => queryClient.setQueryData(reportsQuery.queryKey, [newer]));

    test('is followed as long as nothing was changed here', async () => {
      await openEvaluation(path, { reports: [report] });
      await screen.findByRole('heading', { name: 'Nach Set' });
      arrive();
      await screen.findByRole('heading', { name: 'Nach Sprache' });
      await heading('Meine Karten');
      expect(shownView()).toEqual(viewOf(newer.config, 1));
    });

    test('is not replaced by what was changed here', async () => {
      const { server, user } = await openEvaluation(path, { device: 'desktop', reports: [report] });
      await heading('Meine Karten');
      await user.click(within(await screen.findByRole('table')).getByRole('button', { name: 'Set' }));
      await heading('Meine Karten (geändert)');
      const mine = shownView();
      arrive();
      server.on('PATCH /api/reports/1', refusal(409, 'conflict', 'Inzwischen geändert.'));
      await user.click(await button('Speichern'));
      await screen.findByText('Inzwischen geändert.');
      expect(server.sent('PATCH /api/reports/1')[0]!.body).toEqual({ config: mine.config, before: report.config });
      expect(shownView()).toEqual(mine);
    });
  });

  test('can be renamed and duplicated', async () => {
    const { server, user } = await openEvaluation(path, { reports: [report] });
    await user.click(await button('Speichern und teilen'));
    await user.click(await button('Umbenennen'));
    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Lieblinge{Enter}');
    await heading('Lieblinge');
    await waitFor(() => expect(router.place().sheets).toHaveLength(0));

    await user.click(await button('Speichern und teilen'));
    await user.click(await button('Duplizieren'));
    await user.click(await button('Speichern'));
    await heading('Lieblinge (Kopie)');
    expect(server.sent('POST /api/reports')[0]!.body).toEqual({ name: 'Lieblinge (Kopie)', config: report.config });
  });

  describe('answered late, when one has gone on', () => {
    /** Holds the answer back until the function it returns is called. */
    const holdBack = (server: Awaited<ReturnType<typeof openEvaluation>>['server'], route: string, answer: unknown) => {
      let arrive = () => {};
      const arrived = new Promise<unknown>((resolve) => {
        arrive = () => resolve(answer);
      });
      server.on(route, () => arrived);
      return () => act(async () => arrive());
    };
    /** In the collection, with a form open that has nothing to do with the report. */
    const goOn = async () => {
      act(() => router.closeSheet(Number.POSITIVE_INFINITY));
      await waitFor(() => expect(router.place().sheets).toHaveLength(0));
      act(() => router.switchTab('/sammlung'));
      await waitFor(() => expect(router.place().path).toBe('/sammlung'));
      act(() => router.openSheet('edit', { id: 1 }));
      return router.place();
    };
    const stays = async (place: ReturnType<typeof router.place>) => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(router.place()).toEqual(place);
    };

    test('saving a new one leaves the screen alone', async () => {
      const { server, user } = await openEvaluation(reportPath(report.config), { reports: [] });
      const arrive = holdBack(server, 'POST /api/reports', saved(91, 'Meine Sets', report.config));
      await user.click(await button('Speichern'));
      await user.type(await screen.findByLabelText('Name'), 'Meine Sets{Enter}');
      const place = await goOn();
      await arrive();
      await stays(place);
    });

    test('so does saving what was changed', async () => {
      const { server, user } = await openEvaluation(path, { reports: [report] });
      act(() => router.rename(viewPath(viewOf({ ...report.config, groupBy: ['lang'] }, 1))));
      const arrive = holdBack(server, 'PATCH /api/reports/1', {
        ...report,
        config: { ...report.config, groupBy: ['lang'] },
      });
      await user.click(await button('Speichern und teilen'));
      await user.click(await button('Änderungen speichern'));
      const place = await goOn();
      await arrive();
      await stays(place);
    });

    test('so does a new name', async () => {
      const { server, user } = await openEvaluation(path, { reports: [report] });
      const arrive = holdBack(server, 'PATCH /api/reports/1', { ...report, name: 'Lieblinge' });
      await user.click(await button('Speichern und teilen'));
      await user.click(await button('Umbenennen'));
      await user.type(await screen.findByLabelText('Name'), 'Lieblinge{Enter}');
      const place = await goOn();
      await arrive();
      await stays(place);
    });

    test('so does deleting', async () => {
      const { server, user } = await openEvaluation(path, { reports: [report] });
      const arrive = holdBack(server, 'DELETE /api/reports/1', new Response(null, { status: 204 }));
      await user.click(await button('Speichern und teilen'));
      await user.click(await button('Löschen'));
      const place = await goOn();
      await arrive();
      await stays(place);
    });
  });

  test('a suggested name is never longer than the server allows', async () => {
    const long = saved(1, 'Versicherung: alles, was mehr als 50 Euro wert ist, mit Lagerort und mit Zustand', {});
    expect(long.name).toHaveLength(80);
    const { user } = await openEvaluation(viewPath(viewOf(long.config, 1)), { reports: [long] });
    await user.click(await button('Speichern und teilen'));
    await user.click(await button('Duplizieren'));
    const { value } = (await screen.findByLabelText('Name')) as HTMLInputElement;
    expect(value.length).toBeLessThanOrEqual(80);
    expect(value).toMatch(/^Versicherung: alles, .* … \(Kopie\)$/);
  });

  test('deleting leads to the start and can be taken back', async () => {
    const { server, user } = await openEvaluation(path, { reports: [report] });
    await user.click(await button('Speichern und teilen'));
    await user.click(await button('Löschen'));
    await waitFor(() => expect(router.place().path).toBe('/auswertung'));
    expect(server.sent('DELETE /api/reports/1')).toHaveLength(1);
    await screen.findByText(/^Noch keine\./);
    await user.click(await button('Rückgängig'));
    expect(await screen.findByRole('link', { name: /Meine Karten/ })).toBeTruthy();
    const { name, config: kept } = report;
    expect(server.sent('POST /api/reports')[0]!.body).toEqual({ name, config: kept });
  });

  test('a group can be saved as a report of its own', async () => {
    const [group] = runReport(rows, report.config, fields).groups;
    const { server, user } = await openEvaluation(
      viewPath(openGroup(viewOf(report.config, 1), group!, 'Meine Karten')),
      {
        device: 'desktop',
        reports: [report],
      },
    );
    await user.click(await button('Speichern'));
    expect(((await screen.findByLabelText('Name')) as HTMLInputElement).value).toBe(`Meine Karten (${group!.label})`);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(server.sent('POST /api/reports')).toHaveLength(1));
    expect(server.sent('POST /api/reports')[0]!.body.config.filters).toEqual([group!.filter]);
    // One is still inside the first report.
    await heading(group!.label);
    expect(shownView().opened).toHaveLength(1);
  });
});
