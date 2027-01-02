import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { formatMoney } from '#shared/money.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { DEFAULT_COLUMNS } from '#shared/report/defaults.ts';
import { runReport } from '#shared/report/run.ts';
import { SAMPLE_GAMES, sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { router } from '../../app/router.ts';
import { reportPath, viewPath } from './link.ts';
import { config, fields, heading, openEvaluation, rows, saved, shownView } from './testing.tsx';
import { viewOf } from './view.ts';

const run = (settings: ReportConfig) => runReport(rows, settings, fields);
const button = (name: string | RegExp) => screen.findByRole('button', { name });
/** The total in large type at the top. Queries read a protected space as a normal one. */
const expectTotal = (value: number | null) =>
  screen.findByText(formatMoney(value!).replace('\u00a0', ' '), { selector: 'p' });
/** The button of a group starts with its name. */
const starting = (label: string) => new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

describe('going into a report', () => {
  const start = config({ groupBy: ['game', 'lang'] });
  const [game] = run(start).groups;
  const [lang] = game!.children;

  test('leads from group to group to the single card, and back to where one was', async () => {
    const { user } = await openEvaluation(reportPath(start));
    await heading('Wert nach Sprache');
    await expectTotal(run(start).totals.value);

    await user.click(await button(starting(game!.label)));
    await heading(game!.label);
    expect(shownView().config).toEqual({ ...start, filters: [game!.filter], groupBy: ['lang'] });
    await expectTotal(game!.totals.value);

    await user.click(await button(starting(lang!.label)));
    await heading(lang!.label);
    expect(shownView().config).toEqual({ ...start, filters: [game!.filter, lang!.filter], groupBy: [] });
    await expectTotal(lang!.totals.value);
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links[0]).toBe(`/sammlung/${lang!.rows[0]!.id}`);

    act(() => history.back());
    await heading(game!.label);
    act(() => history.back());
    await heading('Wert nach Sprache');
    expect(shownView().config).toEqual(start);
    await expectTotal(run(start).totals.value);
  });

  test('shows the way and leads back over several steps', async () => {
    const { user } = await openEvaluation(reportPath(start));
    const { index } = router.place();
    await user.click(await button(starting(game!.label)));
    await user.click(await button(starting(lang!.label)));
    const trail = within(await screen.findByRole('navigation', { name: 'Weg in diese Gruppe' }));
    expect(trail.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
      'Wert nach Sprache',
      game!.label,
      lang!.label,
    ]);
    await user.click(trail.getByRole('button', { name: 'Wert nach Sprache' }));
    await heading('Wert nach Sprache');
    expect(router.place().index).toBe(index);
  });

  test('all cards of the groups are one tap away', async () => {
    const { user } = await openEvaluation(reportPath(start));
    await user.click(await button('Einzelne Karten'));
    await heading('Einzelne Karten');
    expect(shownView().config).toEqual({ ...start, groupBy: [] });
    act(() => history.back());
    await heading('Wert nach Sprache');
  });
});

test('names the cards without a price next to the value and leads to them', async () => {
  const { user } = await openEvaluation(reportPath(config({ groupBy: ['set'] })));
  const { withoutPrice } = run(config()).totals;
  expect(withoutPrice).toBeGreaterThan(0);
  await user.click(await button(`${withoutPrice} ohne Preis`));
  await heading('Ohne Preis');
  expect(await screen.findByText('kein Preis', { selector: 'p' })).toBeTruthy();
  expect(run(shownView().config).totals.pieces).toBe(withoutPrice);
});

test('purchase price and gain only cover the cards for which both are known', async () => {
  const { paid, paidPieces, gain, gainPieces } = run(config()).totals;
  await openEvaluation(reportPath(config()));
  const purchase = (await screen.findByText('Kaufpreis')).parentElement!;
  expect(purchase.textContent).toContain(formatMoney(paid!));
  expect(purchase.textContent).toContain(`für ${paidPieces} Karten`);
  const profit = screen.getByText('Gewinn').parentElement!;
  expect(profit.textContent).toContain(formatMoney(Math.abs(gain!)));
  expect(profit.textContent).toContain(`bei ${gainPieces} Karten`);
  expect(gainPieces).toBeLessThan(paidPieces);
});

test.each(['phone', 'desktop'] as const)(
  'marks the prices nobody should take at face value, on the %s',
  async (device) => {
    const price = rows.find((row) => row.price.value !== null)!.price;
    const doubted = [
      sampleRow({ id: 1, name: 'Sicher', price: { ...price, flags: [] } }),
      sampleRow({ id: 2, name: 'Geschätzt', price: { ...price, flags: ['estimate'] } }),
      sampleRow({ id: 3, name: 'Veraltet', price: { ...price, flags: ['old'] } }),
    ];
    await openEvaluation(reportPath(config({ columns: ['name', 'value'] })), { device, cards: doubted });
    /** The whole line of a card. */
    const line = async (name: string) =>
      (await screen.findByRole('link', { name: new RegExp(name) })).closest('li, [role="row"], tr')!.textContent;
    expect(await line('Geschätzt')).toContain('Schätzung');
    expect(await line('Veraltet')).toContain('Älterer Preis');
    expect(await line('Sicher')).not.toMatch(/Schätzung|Älterer Preis/);
  },
);

describe('the history', () => {
  /** What has asked to be told when the history comes into view. */
  let waiting: ((entries: { isIntersecting: boolean }[]) => void)[];
  const lookAt = () =>
    act(() => {
      for (const report of waiting) report([{ isIntersecting: true }]);
    });
  beforeEach(() => {
    waiting = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(report: (typeof waiting)[number]) {
          waiting.push(report);
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  const idsOf = (settings: ReportConfig) =>
    run(settings)
      .rows.map(({ id }) => id)
      .sort((a, b) => a - b);

  test('is only fetched when it is in view, for exactly the visible cards', async () => {
    const settings = config({ filters: [{ field: 'lang', op: 'in', values: ['ja'] }] });
    const { server } = await openEvaluation(reportPath(settings));
    await expectTotal(run(settings).totals.value);
    expect(server.sent('POST /api/history')).toHaveLength(0);
    lookAt();
    await waitFor(() => expect(server.sent('POST /api/history')).toHaveLength(1));
    expect(server.sent('POST /api/history')[0]!.body.entryIds).toEqual(idsOf(settings));
  });

  test('has none of the cards that are gone when a filter happens to fit all that are left', async () => {
    const all = config({ filters: [{ field: 'game', op: 'in', values: SAMPLE_GAMES.map(({ id }) => id) }] });
    const { server } = await openEvaluation(reportPath(all));
    await expectTotal(run(all).totals.value);
    lookAt();
    await waitFor(() => expect(server.sent('POST /api/history')).toHaveLength(1));
    expect(idsOf(all)).toHaveLength(rows.length);
    expect(server.sent('POST /api/history')[0]!.body.entryIds).toEqual(idsOf(all));
  });
});

describe('the table of the desktop', () => {
  const cells = () =>
    screen
      .getAllByRole('row')
      .slice(1, 4)
      .map((row) => within(row).getAllByRole('cell')[0]!.textContent);

  test('is sorted by a click on a head, and by a second one with shift', async () => {
    const settings = config({ columns: ['name', 'set', 'quantity', 'value'] });
    const { user } = await openEvaluation(reportPath(settings), { device: 'desktop' });
    const place = router.place();
    const table = within(await screen.findByRole('table', { name: 'Karten' }));
    await user.click(table.getByRole('button', { name: 'Set' }));
    expect(shownView().config.sort).toEqual([{ field: 'set', dir: 'asc' }]);
    await user.keyboard('{Shift>}');
    await user.click(table.getByRole('button', { name: 'Stückzahl' }));
    await user.keyboard('{/Shift}');
    const sort: ReportConfig['sort'] = [
      { field: 'set', dir: 'asc' },
      { field: 'quantity', dir: 'desc' },
    ];
    expect(shownView().config.sort).toEqual(sort);
    const expected = run({ ...settings, sort });
    await waitFor(() =>
      expect(cells()).toEqual(expected.rows.slice(0, 3).map((row) => expect.stringContaining(row.name))),
    );
    expect(table.getByRole('columnheader', { name: /Set/ }).getAttribute('aria-sort')).toBe('ascending');
    // Changing a report is no step one would have to go back.
    expect(router.place()).toMatchObject({ index: place.index, key: place.key });
  });

  test('adds up in its last line what can be added up', async () => {
    await openEvaluation(reportPath(config({ columns: ['name', 'price', 'quantity', 'value'] })), {
      device: 'desktop',
    });
    const { pieces, value } = run(config()).totals;
    const last = (await screen.findAllByRole('row')).at(-1)!;
    expect(
      within(last)
        .getAllByRole('cell')
        .map(({ textContent }) => textContent),
    ).toEqual(['Gesamt', '', String(pieces), formatMoney(value!)]);
  });

  test('a click anywhere in a row opens the card', async () => {
    const { user } = await openEvaluation(reportPath(config()), { device: 'desktop' });
    const [first] = run(config()).rows;
    const [, row] = await screen.findAllByRole('row');
    await user.click(within(row!).getAllByRole('cell').at(-1)!);
    expect(router.place().path).toBe(`/sammlung/${first!.id}`);
  });
});

describe('a report with products', () => {
  const cards = [
    sampleRow({ id: 1, quantity: 2, paid: 100 }),
    sampleProduct({ id: 2, quantity: 2, paid: 5000 }),
    sampleProduct({ id: 3, product: 'display' }),
  ];
  const onlyProducts = { field: 'kind', op: 'in' as const, values: ['product'] };

  test('counts both, and pieces where there is no room to tell them apart', async () => {
    const { user } = await openEvaluation(reportPath(config({ groupBy: ['set'] })), { cards });
    expect(await screen.findByText('2 Karten und 3 Produkte')).toBeTruthy();
    expect(screen.getByText('Kaufpreis').parentElement!.textContent).toContain('für 4 Stück');
    expect(screen.getByRole('button', { name: /^Testset/ }).textContent).toContain('5 Stück');
    expect(screen.getByText(/Bei Produkten gelten sie für versiegelte Ware/)).toBeTruthy();
    await user.click(await button('Einzelne Einträge'));
    await heading('Einzelne Einträge');
    expect(screen.getByRole('heading', { name: 'Karten und Produkte' })).toBeTruthy();
  });

  test('can be narrowed to one kind right beside the other filters', async () => {
    const { user } = await openEvaluation(reportPath(config({ groupBy: ['set'] })), { cards });
    expect(screen.getByRole('button', { name: 'Seltenheit' })).toBeTruthy();
    await user.click(await button('Karte oder Produkt'));
    const sheet = within(await screen.findByRole('dialog'));
    await user.click(sheet.getByRole('checkbox', { name: /Produkt/ }));
    await user.click(sheet.getByRole('button', { name: '3 Produkte zeigen' }));
    await heading('Nur Produkte');
    expect(await screen.findByText('3 Produkte', { selector: 'p' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Einzelne Produkte' })).toBeTruthy();
    // No product has a rarity.
    expect(screen.queryByRole('button', { name: 'Seltenheit' })).toBe(null);
    expect(screen.getByRole('button', { name: 'Produktart' })).toBeTruthy();
  });

  test('has columns and a name for the table that fit both', async () => {
    const opened = await openEvaluation(reportPath(config({ groupBy: ['set'] })), { cards, device: 'desktop' });
    expect(await screen.findByRole('columnheader', { name: 'Stück' })).toBeTruthy();
    await opened.user.click(await button('Einzelne Einträge'));
    expect(await screen.findByRole('table', { name: 'Karten und Produkte' })).toBeTruthy();
    expect(document.querySelectorAll('[data-product]')).toHaveLength(2);
  });

  test('says what is missing when nothing fits', async () => {
    await openEvaluation(reportPath(config({ search: 'gibt es nicht' })), { cards });
    expect(await screen.findByText('Nichts passt')).toBeTruthy();
    act(() => router.rename(reportPath(config({ search: 'gibt es nicht', filters: [onlyProducts] }))));
    expect(await screen.findByText('Kein Produkt passt')).toBeTruthy();
    expect(screen.getByText('Auf Suche und Filter dieser Auswertung passt kein Produkt deiner Sammlung.')).toBeTruthy();
  });
});

describe('what can go wrong', () => {
  test('a damaged address leads to the own reports', async () => {
    const { user } = await openEvaluation('/auswertung/ansicht/abc');
    expect(await screen.findByText('Diese Adresse ist unvollständig')).toBeTruthy();
    await user.click(await button('Zu deinen Auswertungen'));
    await screen.findByText('Fertige');
    expect(router.place().path).toBe('/auswertung');
  });

  test('when no card fits, one tap takes search and filters away', async () => {
    const settings = config({ search: 'gibt es nicht', filters: [{ field: 'lang', op: 'in', values: ['de'] }] });
    const { user } = await openEvaluation(reportPath(settings));
    await screen.findByText('Keine Karte passt');
    await user.click(await button('Filter zurücksetzen'));
    expect(shownView().config).toEqual(config());
    await expectTotal(run(config()).totals.value);
  });

  test('inside a group the group itself stays', async () => {
    const groups = config({ groupBy: ['game', 'lang'] });
    const [game] = run(groups).groups;
    const { user } = await openEvaluation(reportPath(groups));
    await user.click(await button(starting(game!.label)));
    act(() => router.rename(viewPath({ ...shownView(), config: { ...shownView().config, search: 'gibt es nicht' } })));
    await user.click(await button('Filter zurücksetzen'));
    await heading(game!.label);
    await expectTotal(game!.totals.value);
  });

  test('a filter for something that no longer exists does not go unnoticed', async () => {
    const lost = { field: 'pokemon.gone', op: 'in' as const, values: ['x'] };
    const kept = { field: 'lang', op: 'in' as const, values: ['ja'] };
    const report = saved(4, 'Alte Auswertung', { filters: [lost, kept], groupBy: ['pokemon.gone', 'set'] });
    const { user } = await openEvaluation(viewPath(viewOf(report.config, 4)), { reports: [report] });
    await heading('Alte Auswertung');
    expect(screen.getByText(/Ein Filter dieser Auswertung gilt nicht mehr/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Nach Set' })).toBeTruthy();
    await expectTotal(run(config({ filters: [kept] })).totals.value);
    await user.click(await button('Filter entfernen'));
    expect(shownView().config.filters).toEqual([kept]);
    expect(screen.queryByText(/gilt nicht mehr/)).toBe(null);
  });

  test('a table whose columns have all disappeared has the usual ones', async () => {
    await openEvaluation(reportPath(config({ columns: ['pokemon.gone'] })), { device: 'desktop' });
    const heads = await screen.findAllByRole('columnheader');
    expect(heads.map(({ textContent }) => textContent)).toEqual(
      run(config({ columns: [...DEFAULT_COLUMNS.pdf] })).columns.map(({ label }) => label),
    );
  });

  test('an empty collection says how that changes', async () => {
    await openEvaluation(reportPath(config()), { cards: [] });
    expect(await screen.findByText('Noch nichts auszuwerten')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Speichern und teilen' })).toBe(null);
  });
});

test('other cards or another order begin at the first one, another column leaves everything where it is', async () => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -1000));
  onTestFinished(() => void vi.restoreAllMocks());
  const settings = config({ columns: ['name', 'value'] });
  const { user } = await openEvaluation(reportPath(settings), { device: 'desktop' });
  const table = await screen.findByRole('table', { name: 'Karten' });
  window.scrollTo(0, 1000);
  act(() => router.rename(reportPath({ ...settings, columns: ['name', 'value', 'set'] })));
  const head = await within(table).findByRole('button', { name: 'Set' });
  expect(scrollY).toBe(1000);
  await user.click(head);
  await waitFor(() => expect(scrollY).toBe(0));
  expect(shownView().config.sort).toEqual([{ field: 'set', dir: 'asc' }]);
  window.scrollTo(0, 1000);
  act(() => router.rename(reportPath({ ...shownView().config, search: 'a' })));
  await waitFor(() => expect(scrollY).toBe(0));
});

test('searching changes the report after a short pause, without a new step', async () => {
  const { user } = await openEvaluation(reportPath(config()), { device: 'desktop' });
  const { index } = router.place();
  await user.type(await screen.findByRole('searchbox'), 'flamm');
  await waitFor(() => expect(shownView().config.search).toBe('flamm'));
  await expectTotal(run(config({ search: 'flamm' })).totals.value);
  expect(router.place().index).toBe(index);
});
