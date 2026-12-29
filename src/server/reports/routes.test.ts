import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ExportRequest, SavedReport } from '#shared/api.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { defaultConfig } from '#shared/report/defaults.ts';
import { reportFields } from '#shared/report/fields.ts';
import { runReport } from '#shared/report/run.ts';
import { valueHistory } from '../collection/history.ts';
import { addEntry, listCollection } from '../collection/service.ts';
import { log } from '../log.ts';
import { GUEST, OWNER, type TestContext, testContext, testServer } from '../testing.ts';
import { printPdf } from './pdf/print.ts';
import { linesOf, readPdf } from './pdf/testing.ts';
import { registerReports } from './routes.ts';
import { followMovedSets } from './service.ts';

vi.mock('./pdf/print.ts', { spy: true });
vi.mock('../collection/history.ts', { spy: true });

let ctx: TestContext;
let app: FastifyInstance;
let guest: FastifyInstance;
beforeEach(async () => {
  ctx = await testContext();
  app = testServer(ctx, [registerReports]);
  guest = testServer(ctx, [registerReports], GUEST);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all([app.close(), guest.close()]);
  ctx.close();
});

const config = defaultConfig('pdf');
const send = (method: 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object, server = app) =>
  server.inject({ method, url: `/api/reports${url}`, payload });
const list = async (server = app) => (await server.inject('/api/reports')).json<SavedReport[]>();
const save = async (name: string) => (await send('POST', '', { name, config })).json<SavedReport>();
const exported = (changes: Partial<ExportRequest> = {}, server = app) =>
  send('POST', '/export', { title: 'Mein Bericht', format: 'csv', config, ...changes }, server);

test('reports are saved, changed, deleted and listed by name', async () => {
  const second = await save('Übersicht 10');
  const first = await save('  U\u0308bersicht 9 ');
  expect(first).toEqual({ id: expect.any(Number), name: 'Übersicht 9', config, updatedAt: ctx.now().toISOString() });
  await save('Alte Karten');
  expect((await list()).map(({ name }) => name)).toEqual(['Alte Karten', 'Übersicht 9', 'Übersicht 10']);

  const renamed = await send('PATCH', `/${first.id}`, { name: 'Verkaufen' });
  expect(renamed.json()).toEqual({ ...first, name: 'Verkaufen' });
  const changed = await send('PATCH', `/${first.id}`, { config: { ...config, groupBy: ['set'] } });
  expect(changed.json()).toMatchObject({ name: 'Verkaufen', config: { groupBy: ['set'] } });

  const deleted = await send('DELETE', `/${second.id}`);
  expect([deleted.statusCode, deleted.body]).toEqual([204, '']);
  expect((await list()).map(({ name }) => name)).toEqual(['Alte Karten', 'Verkaufen']);
});

test('the report of another person does not exist', async () => {
  const own = await save('Geheim');
  expect(await list(guest)).toEqual([]);
  for (const answer of [
    await send('PATCH', `/${own.id}`, { name: 'Meins' }, guest),
    await send('DELETE', `/${own.id}`, undefined, guest),
    await send('DELETE', '/4711'),
  ]) {
    expect(answer.statusCode).toBe(404);
    expect(answer.json()).toEqual({ code: 'not-found', message: 'Diese Auswertung gibt es nicht mehr.' });
  }
  expect(await list()).toEqual([own]);
});

test('names have 1 to 80 characters, and only real configurations are saved', async () => {
  expect((await send('POST', '', { name: 'x'.repeat(80), config })).statusCode).toBe(200);
  for (const name of ['', '   ', 'x'.repeat(81), 5, undefined]) {
    const answer = await send('POST', '', { name, config });
    expect([answer.statusCode, answer.json().message]).toEqual([
      400,
      'Bitte gib der Auswertung einen Namen mit höchstens 80 Zeichen.',
    ]);
  }
  for (const broken of [{}, { ...config, groupBy: ['a', 'b', 'c', 'd', 'e'] }, { ...config, filters: [{ op: 'x' }] }]) {
    const answer = await send('POST', '', { name: 'Kaputt', config: broken });
    expect([answer.statusCode, answer.json().code]).toEqual([400, 'bad-request']);
  }
  expect(await list()).toHaveLength(1);
});

test('a change made on another device in the meantime is not overwritten', async () => {
  const { id } = await save('Teure Karten');
  const bySet = { ...config, groupBy: ['set'] };
  const byLang = { ...config, groupBy: ['lang'] };
  expect((await send('PATCH', `/${id}`, { config: bySet, before: config })).statusCode).toBe(200);
  // Another name does not get in the way of what the report shows.
  await send('PATCH', `/${id}`, { name: 'Wertvolle Karten' });
  const late = await send('PATCH', `/${id}`, { config: byLang, before: config });
  expect([late.statusCode, late.json().message]).toEqual([
    409,
    'Diese Auswertung wurde inzwischen auf einem anderen Gerät geändert. Speichere deine als neue Auswertung, dann bleibt beides erhalten.',
  ]);
  expect((await list())[0]).toMatchObject({ name: 'Wertvolle Karten', config: bySet });
  expect((await send('PATCH', `/${id}`, { config: byLang, before: bySet })).statusCode).toBe(200);
});

test('a card can be found by the longest note it may have', async () => {
  const long = { ...config, filters: [{ field: 'note', op: 'in', values: ['x'.repeat(2000)] }] };
  expect((await send('POST', '', { name: 'Notiz', config: long })).statusCode).toBe(200);
});

test('saved reports follow a set that gets another key', async () => {
  const set = (...values: string[]) => ({ ...config, filters: [{ field: 'set', op: 'in' as const, values }] });
  const parted = await send('POST', '', { name: 'Neu', config: set('pokemon/old', 'pokemon/german/perfect-order') });
  const other = await send('POST', '', { name: 'Fremd', config: set('pokemon/unknown') });
  ctx.db.exec(`INSERT INTO cat.moved (old_key, new_key, game) VALUES
    ('pokemon/old/1', 'pokemon/german/perfect-order/012', 'pokemon'),
    ('pokemon/old/2', 'pokemon/japanese/nihil-zero/012', 'pokemon'),
    ('pokemon/older/2', 'pokemon/japanese/nihil-zero/013', 'pokemon')`);
  followMovedSets(ctx.db);
  const configOf = async (id: number) => (await list()).find((report) => report.id === id)!.config;
  expect(await configOf(parted.json().id)).toEqual(set('pokemon/german/perfect-order', 'pokemon/japanese/nihil-zero'));
  expect(await configOf(other.json().id)).toEqual(set('pokemon/unknown'));
});

test('a report with fields that no longer exist can still be read and exported', async () => {
  addEntry(ctx, OWNER.id, { printKey: 'pokemon/german/perfect-order/012', requestId: 'one' });
  const old = {
    ...config,
    filters: [{ field: 'pokemon.gone', op: 'in', values: ['x'] }],
    groupBy: ['pokemon.gone'],
    sort: [{ field: 'pokemon.gone', dir: 'asc' }],
    columns: ['pokemon.gone'],
  };
  ctx.db
    .prepare("INSERT INTO main.report (user_id, name, config, updated_at) VALUES (?, 'Alt', ?, '2026-01-01T00:00:00Z')")
    .run(OWNER.id, JSON.stringify(old));
  const [report] = await list();
  expect(report).toMatchObject({ name: 'Alt', config: old });
  const lines = (await exported({ config: report!.config })).body.split('\r\n');
  expect(lines[0]).toBe('\ufeffName;Set;Nummer;Sprache;Variante;Zustand;Stückzahl;Preis;Wert');
  expect(lines[1]).toMatch(/^Silvarro/);
});

test('both files have the cards and the total of the screen, and nothing of somebody else', async () => {
  addEntry(ctx, OWNER.id, { printKey: 'pokemon/german/perfect-order/012', requestId: 'one', quantity: 3 });
  addEntry(ctx, OWNER.id, { printKey: 'pokemon/japanese/nihil-zero/012', requestId: 'two' });
  addEntry(ctx, GUEST.id, { printKey: 'pokemon/german/perfect-order/001', requestId: 'three' });
  const csv = await exported({ title: 'Wert für ムニキスゼロ' });
  expect(csv.headers).toMatchObject({
    'content-type': 'text/csv; charset=utf-8',
    'cache-control': 'no-store',
    'content-disposition':
      `attachment; filename="Kartei Wert fuer 2026-12-29.csv"; filename*=UTF-8''` +
      `${encodeURIComponent('Kartei Wert für ムニキスゼロ 2026-12-29.csv')}`,
  });
  expect(csv.body.split('\r\n')).toHaveLength(4);
  expect(csv.body).not.toContain('Webarak');

  const pdf = await exported({ format: 'pdf' });
  expect([pdf.statusCode, pdf.headers['content-type']]).toEqual([200, 'application/pdf']);
  const rows = listCollection(ctx, OWNER.id);
  const { totals } = runReport(rows, config, reportFields(ctx.games.map(({ meta }) => meta)));
  const text = readPdf(pdf.rawPayload).flatMap(linesOf).join('\n');
  expect(text).toContain(`Gesamtwert\n${(totals.value! / 100).toFixed(2).replace('.', ',')} €`);
  expect(text).not.toContain('Webarak');

  const nothing = readPdf(
    (await exported({ format: 'pdf' }, testServer(ctx, [registerReports], { ...GUEST, id: 3 }))).rawPayload,
  );
  expect(linesOf(nothing[0]!)).toContain('Zu diesem Bericht gehört keine Karte.');
});

test('the history in a PDF is the one of its cards', async () => {
  addEntry(ctx, OWNER.id, { printKey: 'pokemon/german/perfect-order/012', requestId: 'one', quantity: 3 });
  addEntry(ctx, OWNER.id, { printKey: 'pokemon/japanese/nihil-zero/012', requestId: 'two' });
  const german: ReportConfig = { ...config, filters: [{ field: 'lang', op: 'in', values: ['de'] }] };
  for (const [part, quantity] of [
    [config, 4],
    [german, 3],
  ] as const) {
    await exported({ format: 'pdf', config: part });
    const [{ rows, history }] = vi.mocked(printPdf).mock.lastCall!;
    const { value } = runReport(rows, part, reportFields(ctx.games.map(({ meta }) => meta))).totals;
    expect(value).toBeGreaterThan(0);
    expect(history.at(-1)).toMatchObject({ value, quantity });
  }
});

test('a PDF is made from the same cards as the screen', async () => {
  addEntry(ctx, OWNER.id, { printKey: 'pokemon/german/perfect-order/012', requestId: 'one' });
  addEntry(ctx, OWNER.id, { printKey: 'pokemon/german/perfect-order/001', requestId: 'two' });
  const all = listCollection(ctx, OWNER.id);
  const german: ReportConfig = { ...config, filters: [{ field: 'lang', op: 'in', values: ['de'] }] };
  await exported({ format: 'pdf', config: { ...german, sort: [{ field: 'number', dir: 'asc' }] } });
  // In the order of the collection. Sorted already, some would change places when they are sorted a second time.
  expect(vi.mocked(printPdf).mock.lastCall![0].rows).toEqual(all);
  // Every card left is a German one, but the collection may have had others.
  expect(vi.mocked(valueHistory).mock.lastCall![2]).toMatchObject({
    entryIds: expect.arrayContaining(all.map(({ id }) => id)),
  });
  await exported({ format: 'pdf' });
  expect(vi.mocked(valueHistory).mock.lastCall![2]).toMatchObject({ entryIds: null });
});

test('a client that goes away stops the work without an error in the log', async () => {
  addEntry(ctx, OWNER.id, { printKey: 'pokemon/german/perfect-order/012', requestId: 'one' });
  const errors = vi.spyOn(log, 'error').mockImplementation(() => {});
  await app.listen({ port: 0, host: '127.0.0.1' });
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/reports/export`;
  const request = (signal?: AbortSignal) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Bericht', format: 'pdf', config }),
      signal,
    });
  const print = vi.mocked(printPdf).mockClear();

  const controller = new AbortController();
  const leaving = request(controller.signal);
  await expect.poll(() => print.mock.calls.length).toBe(1);
  controller.abort();
  await expect(leaving).rejects.toThrow('aborted');
  await expect(print.mock.results[0]!.value).rejects.toThrow('abgebrochen');
  // The next one gets its turn.
  expect((await request()).status).toBe(200);
  expect(errors).not.toHaveBeenCalled();
});
