import { describe, expect, test } from 'vitest';
import type { CollectionRow } from '#shared/card.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { reportFields } from '#shared/report/fields.ts';
import { runReport } from '#shared/report/run.ts';
import { SAMPLE_GAMES, sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { writeCsv } from './csv.ts';

const fields = reportFields(SAMPLE_GAMES);
const csv = (rows: Partial<CollectionRow>[], columns: string[], more: Partial<ReportConfig> = {}) => {
  const config = { search: '', filters: [], groupBy: [], sort: [], columns, ...more };
  const file = writeCsv(
    runReport(
      rows.map((row, i) => sampleRow({ id: i + 1, ...row })),
      config,
      fields,
    ),
  );
  // Excel only recognises UTF-8 by these three bytes.
  expect(file.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
  return file.subarray(3).toString();
};
const priced = (value: number | null) => ({ ...sampleRow().price, value });

test('a German Excel gets semicolons, decimal commas, days and empty cells', () => {
  const rows = [
    { name: 'リザードン', nameAlt: 'Äther', price: priced(123_450), quantity: 2, paid: 130_000, paidOn: '2026-01-31' },
    { name: 'Neon', price: priced(null) },
  ];
  expect(csv(rows, ['name', 'number', 'quantity', 'price', 'value', 'paid', 'gain', 'paidOn', 'note'])).toBe(
    'Name;Nummer;Stückzahl;Preis;Wert;Kaufpreis;Gewinn;Kaufdatum;Notiz\r\n' +
      'Äther (リザードン);001/100;2;1234,50;2469,00;1300,00;-131,00;31.01.2026;\r\n' +
      'Neon;001/100;1;;;;;;\r\n',
  );
});

test('separators, quotes and line breaks stay inside their cell', () => {
  const rows = [{ name: 'A;B', location: 'Ordner "Rot"', note: 'eins\r\nzwei' }];
  expect(csv(rows, ['name', 'location', 'note'])).toBe(
    'Name;Lagerort;Notiz\r\n"A;B";"Ordner ""Rot""";"eins\r\nzwei"\r\n',
  );
});

test('a text never becomes a formula, a negative number stays one', () => {
  const rows = ['=1+1', '+49 170', '-Box', '@Home', '\tTab', '\rCR', '=HYPERLINK("http://example.com";"Hier")'].map(
    (location) => ({ location, change7: -548 }),
  );
  // Places are trimmed when they are stored, so these two are read as the report field gives them.
  expect(csv(rows, ['location', 'change7']).split('\r\n').slice(1, -1)).toEqual([
    "'=1+1;-5,48",
    "'+49 170;-5,48",
    "'-Box;-5,48",
    "'@Home;-5,48",
    'Tab;-5,48',
    'CR;-5,48',
    `"'=HYPERLINK(""http://example.com"";""Hier"")";-5,48`,
  ]);
});

test('numbers of cards and places are not turned into days or shorter numbers', () => {
  const kept = ['016', '4/62', '012/088', '31/12', '9.5', '1-2', '1-2-3', '1E5', '4521329364551', 'Mai 2026'];
  const plain = ['102', '13/88', '001/100', 'TG05/TG30', 'β011', '9,5', 'Box 1', 'Maike 3a'];
  const cells = csv(
    [...kept, ...plain].map((number) => ({ number })),
    ['number'],
  );
  expect(cells.split('\r\n').slice(1, -1)).toEqual([...kept.map((number) => `${number}\u00a0`), ...plain]);
});

test('a grouped report names the groups first and has every card once, in the order of the screen', () => {
  const rows: Partial<CollectionRow>[] = [
    { name: 'Cent', attrs: { types: ['Grass'] }, price: priced(1) },
    { name: 'Doppel', attrs: { types: ['Fire', 'Water'] }, price: priced(900) },
    { name: 'Ohne', attrs: {}, price: priced(100) },
    { name: 'Feuer', attrs: { types: ['Fire'] }, price: priced(5000), paidOn: '2026-12-05' },
  ];
  const sort: ReportConfig['sort'] = [{ field: 'value', dir: 'desc' }];
  expect(csv(rows, ['name'], { groupBy: ['pokemon.types', 'paidOn'], sort })).toBe(
    'Gruppe: Typ;Gruppe: Kaufdatum;Name\r\n' +
      'Feuer;Dezember 2026\u00a0;Feuer\r\n' +
      'Feuer, Wasser;Ohne Kaufdatum;Doppel\r\n' +
      'Ohne Typ;Ohne Kaufdatum;Ohne\r\n' +
      'Pflanze;Ohne Kaufdatum;Cent\r\n',
  );
});

describe('with sealed products', () => {
  const rows = [{ name: 'Glut' }, sampleProduct({ id: 2, name: '=Box' })];

  test('a column behind the name says what each line is', () => {
    expect(csv(rows, ['set', 'name', 'number', 'condition', 'price'])).toBe(
      'Set;Name;Art;Nummer;Zustand;Preis\r\n' +
        'Testset;Glut;Karte;001/100;Near Mint;5,00\r\n' +
        "Testset;'=Box;Top-Trainer-Box;;Versiegelt;60,00\r\n",
    );
    expect(csv(rows, ['quantity'], { groupBy: ['lang'] })).toBe(
      'Gruppe: Sprache;Art;Stückzahl\r\nDeutsch;Karte;1\r\nDeutsch;Top-Trainer-Box;1\r\n',
    );
  });

  test('a file with nothing but products has no column for what only cards have', () => {
    const filters = [{ field: 'kind', op: 'in' as const, values: ['product'] }];
    expect(csv(rows, ['name', 'number', 'rarity', 'variant', 'condition'], { filters })).toBe(
      "Name;Produktart;Zustand\r\n'=Box;Top-Trainer-Box;Versiegelt\r\n",
    );
  });

  test('a file that says it already, or that has only cards, stays as it is', () => {
    expect(csv(rows, ['name', 'product'])).toBe("Name;Produktart\r\nGlut;\r\n'=Box;Top-Trainer-Box\r\n");
    expect(csv(rows.slice(0, 1), ['name'])).toBe('Name\r\nGlut\r\n');
  });
});

test('a report without a card is a table with a head', () => {
  expect(csv([], ['name', 'value'], { groupBy: ['set'] })).toBe('Gruppe: Set;Name;Wert\r\n');
});
