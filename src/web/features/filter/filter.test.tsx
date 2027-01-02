import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, test } from 'vitest';
import type { CollectionRow } from '#shared/card.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { defaultConfig } from '#shared/report/defaults.ts';
import { reportFields } from '#shared/report/fields.ts';
import { SAMPLE_DAY, SAMPLE_GAMES, sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { useSheet } from '../../app/router.ts';
import { fakeServer, show } from '../../testing.tsx';
import { FilterBar } from './FilterBar.tsx';
import { type FilterRequest, FilterSheet } from './FilterSheet.tsx';
import { countPieces, fieldSections, withFilter } from './filters.ts';

const price = (value: number | null) => ({ value, origin: 'cardmarket' as const, day: SAMPLE_DAY, flags: [] });
const rows: CollectionRow[] = [
  sampleRow({ id: 1, lang: 'de', quantity: 3, price: price(80), location: 'Ordner 1' }),
  sampleRow({ id: 2, lang: 'ja', quantity: 1, price: price(6000), location: null }),
  sampleRow({
    id: 3,
    lang: 'en',
    quantity: 2,
    price: price(null),
    location: null,
    change30: -100,
    addedAt: '2026-01-02T12:00:00.000Z',
  }),
];

let latest: ReportConfig;
const Tool = ({ start = defaultConfig('phone'), cards = rows }: { start?: ReportConfig; cards?: CollectionRow[] }) => {
  const [config, setConfig] = useState(start);
  const sheet = useSheet<FilterRequest>('filter');
  latest = config;
  return (
    <>
      <FilterBar
        rows={cards}
        config={config}
        onChange={setConfig}
        onOpen={(field) => sheet.open({ field })}
        quick={['lang', 'price']}
      />
      <FilterSheet sheet={sheet} rows={cards} config={config} onChange={setConfig} />
    </>
  );
};
const open = async (chip: string, cards?: CollectionRow[]) => {
  const user = userEvent.setup();
  fakeServer();
  show(<Tool cards={cards} />);
  await user.click(screen.getByRole('button', { name: chip }));
  const sheet = within(await screen.findByRole('dialog'));
  return { user, sheet };
};

test('ticking values filters at once and says how many cards remain', async () => {
  const { user, sheet } = await open('Sprache');
  await user.click(sheet.getByRole('checkbox', { name: /Deutsch/ }));
  expect(latest.filters).toEqual([{ field: 'lang', op: 'in', values: ['de'] }]);
  expect(sheet.getByRole('button', { name: '3 Karten zeigen' })).toBeTruthy();
  // The other languages stay on offer, otherwise nobody could tick a second one.
  await user.click(sheet.getByRole('checkbox', { name: /Japanisch/ }));
  expect(sheet.getByRole('button', { name: '4 Karten zeigen' })).toBeTruthy();
  await user.click(sheet.getByText('Alle außer diesen'));
  expect(latest.filters).toEqual([{ field: 'lang', op: 'notIn', values: ['de', 'ja'] }]);
  expect(sheet.getByRole('button', { name: '2 Karten zeigen' })).toBeTruthy();
  await user.click(sheet.getByRole('checkbox', { name: /Deutsch/ }));
  await user.click(sheet.getByRole('checkbox', { name: /Japanisch/ }));
  expect(latest.filters).toEqual([]);
});

test('a price range comes from a band, from typing or from the question whether there is a price', async () => {
  const { user, sheet } = await open('Preis');
  await user.click(sheet.getByRole('button', { name: '50 bis 100 €' }));
  expect(latest.filters).toEqual([{ field: 'price', op: 'range', min: 5000, max: 9999 }]);
  expect(sheet.getByLabelText<HTMLInputElement>('Ab').value).toBe('50,00');
  await user.clear(sheet.getByLabelText('Bis'));
  expect(latest.filters).toEqual([{ field: 'price', op: 'range', min: 5000, max: null }]);
  await user.click(sheet.getByRole('radio', { name: 'Ohne Preis' }));
  expect(latest.filters).toEqual([{ field: 'price', op: 'known', known: false }]);
  expect(sheet.getByRole('button', { name: '2 Karten zeigen' })).toBeTruthy();
  await user.click(sheet.getByRole('button', { name: 'Zurücksetzen' }));
  expect(latest.filters).toEqual([]);
});

test('with products among the cards the sheet counts pieces, and products when only those are left', async () => {
  const { user, sheet } = await open('Filter', [...rows, sampleProduct({ id: 9, quantity: 2 })]);
  expect(sheet.getByRole('button', { name: '8 Stück zeigen' })).toBeTruthy();
  await user.click(sheet.getByRole('button', { name: 'Karte oder Produkt' }));
  await user.click(await sheet.findByRole('checkbox', { name: /Produkt/ }));
  expect(sheet.getByRole('button', { name: '2 Produkte zeigen' })).toBeTruthy();
  await user.click(sheet.getByRole('button', { name: 'Zurück' }));
  await user.click(await sheet.findByRole('button', { name: /^Preis$/ }));
  expect(await sheet.findByRole('radio', { name: 'Alle' })).toBeTruthy();
  await user.click(sheet.getByRole('radio', { name: 'Ohne Preis' }));
  expect(sheet.getByRole('button', { name: 'Keine Produkte' })).toBeTruthy();
  await user.click(sheet.getByRole('button', { name: 'Zurücksetzen' }));
  await user.type(sheet.getByLabelText('Ab'), '9999');
  expect(sheet.getByRole('button', { name: 'Keine Produkte' })).toBeTruthy();
});

test('the last days are a period that moves on, not a date', async () => {
  const { user, sheet } = await open('Filter');
  await user.click(sheet.getByRole('button', { name: 'Hinzugefügt' }));
  await user.click(await sheet.findByRole('button', { name: 'Letzte 30 Tage' }));
  expect(latest.filters).toEqual([{ field: 'addedAt', op: 'last', days: 30 }]);
  expect(sheet.getByLabelText<HTMLInputElement>('Von').value).toBe('');
  await user.click(sheet.getByRole('button', { name: 'Zurück' }));
  expect(await sheet.findByText('Hinzugefügt in den letzten 30 Tagen')).toBeTruthy();
});

test('all fields lead to their choices, and losses can be entered with a minus', async () => {
  const { user, sheet } = await open('Filter');
  await user.click(sheet.getByRole('button', { name: 'Änderung in 30 Tagen' }));
  await user.click(await sheet.findByRole('button', { name: 'Gefallen' }));
  expect(latest.filters).toEqual([{ field: 'change30', op: 'range', min: null, max: -1 }]);
  await user.clear(sheet.getByLabelText('Bis'));
  await user.type(sheet.getByLabelText('Bis'), '-0,50');
  expect(latest.filters).toEqual([{ field: 'change30', op: 'range', min: null, max: -50 }]);
  await user.click(sheet.getByRole('button', { name: 'Zurück' }));
  expect(await sheet.findByText('Änderung in 30 Tagen bis -0,50 €')).toBeTruthy();
  await user.click(sheet.getByRole('button', { name: '2 Karten zeigen' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
});

test('chips name the filters that are set and take them away one by one', async () => {
  const user = userEvent.setup();
  fakeServer();
  const start: ReportConfig = {
    ...defaultConfig('phone'),
    filters: [
      { field: 'lang', op: 'in', values: ['ja', 'en'] },
      { field: 'location', op: 'known', known: false },
    ],
  };
  show(<Tool start={start} />);
  expect(screen.getByRole('button', { name: 'Filter (2)' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Sprache' })).toBe(null);
  await user.click(screen.getByRole('button', { name: /^Sprache: .* entfernen$/ }));
  expect(latest.filters).toEqual([{ field: 'location', op: 'known', known: false }]);
  expect(screen.getByRole('button', { name: 'Sprache' })).toBeTruthy();
});

test('fields that cannot tell the cards apart are left out unless they are set', () => {
  const fields = reportFields(SAMPLE_GAMES);
  const titles = (use: 'filter' | 'group', chosen: string[] = []) =>
    fieldSections(fields, use, rows, { pokemon: 'Pokémon', cyberpunk: 'Cyberpunk TCG' }, chosen);
  const ids = (use: 'filter' | 'group', chosen?: string[]) =>
    titles(use, chosen).flatMap((section) => section.fields.map(({ id }) => id));
  expect(ids('filter')).toContain('lang');
  expect(ids('filter')).not.toContain('game');
  expect(ids('filter', ['game'])).toContain('game');
  expect(ids('group')).toContain('game');
  expect(titles('group').map(({ title }) => title)).not.toContain('Cyberpunk TCG');
  // Every field that can be filtered has a place in the list.
  const everything = fieldSections(
    fields,
    'filter',
    rows,
    {},
    fields.map(({ id }) => id),
  );
  const offered = everything.flatMap((section) => section.fields.map(({ id }) => id));
  expect(offered.sort()).toEqual(
    fields
      .filter(({ can }) => can.filter)
      .map(({ id }) => id)
      .sort(),
  );
});

test('nobody is asked about products before there is one', () => {
  const fields = reportFields(SAMPLE_GAMES);
  const ids = (use: 'filter' | 'group' | 'column', of = rows) =>
    fieldSections(fields, use, of, {}).flatMap((section) => section.fields.map(({ id }) => id));
  const mixed = [...rows, sampleProduct({ id: 90 }), sampleProduct({ id: 91, product: 'tin' })];
  for (const use of ['filter', 'group', 'column'] as const) {
    expect(ids(use)).not.toContain('kind');
    expect(ids(use)).not.toContain('product');
    expect(ids(use, mixed)).toEqual(expect.arrayContaining(['kind', 'product']));
  }
  const firstTitle = (of: CollectionRow[]) => fieldSections(fields, 'filter', of, {})[0]!.title;
  expect([firstTitle(rows), firstTitle(mixed)]).toEqual(['Karte', 'Merkmale']);
});

test('a changed filter keeps its place, and only pieces are counted', () => {
  const fields = reportFields(SAMPLE_GAMES);
  const start = withFilter(
    withFilter(defaultConfig('phone'), 'lang', { field: 'lang', op: 'in', values: ['de'] }),
    'set',
    {
      field: 'set',
      op: 'known',
      known: true,
    },
  );
  const changed = withFilter(start, 'lang', { field: 'lang', op: 'in', values: ['ja'] });
  expect(changed.filters.map(({ field }) => field)).toEqual(['lang', 'set']);
  expect(countPieces([...rows, sampleProduct({ id: 9, quantity: 2 })], changed, fields)).toEqual({
    cards: 1,
    products: 0,
  });
  expect(withFilter(changed, 'lang', null).filters.map(({ field }) => field)).toEqual(['set']);
});
