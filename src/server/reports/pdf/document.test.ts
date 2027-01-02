import { describe, expect, test } from 'vitest';
import type { CollectionRow, PriceInfo } from '#shared/card.ts';
import { DEFAULT_FACTORS } from '#shared/conditions.ts';
import { cardsText } from '#shared/counts.ts';
import { formatChange, formatMoney } from '#shared/money.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { DEFAULT_COLUMNS, READY_REPORTS } from '#shared/report/defaults.ts';
import { describeReport } from '#shared/report/describe.ts';
import { reportFields } from '#shared/report/fields.ts';
import { type Group, runReport } from '#shared/report/run.ts';
import { SAMPLE_DAY, SAMPLE_GAMES, sampleProduct, sampleRow, sampleRows } from '#shared/report/sample.ts';
import { writePdf } from './document.ts';
import { UNKNOWN } from './fonts.ts';
import type { PdfTask } from './task.ts';
import { linesOf, type PrintedPage, type PrintedText, readPdf } from './testing.ts';

const fields = reportFields(SAMPLE_GAMES);
const DEFAULT: ReportConfig = {
  search: '',
  filters: [],
  groupBy: [],
  sort: [{ field: 'value', dir: 'desc' }],
  columns: [...DEFAULT_COLUMNS.pdf],
};

const print = async (rows: CollectionRow[], changes: Partial<ReportConfig> = {}, more: Partial<PdfTask> = {}) => {
  const config = { ...DEFAULT, ...changes };
  const file = await writePdf({
    title: 'Meine Auswertung',
    day: SAMPLE_DAY,
    config,
    phrases: describeReport(config, fields, rows),
    rows,
    history: [],
    games: SAMPLE_GAMES,
    factors: { on: false, percent: DEFAULT_FACTORS },
    ...more,
  });
  const pages = readPdf(file);
  return { pages, lines: pages.map(linesOf), report: runReport(rows, config, fields) };
};
/** Text without line breaks and spaces, which depend on the width of the columns. */
const squeezed = (pages: PrintedPage[]) =>
  pages.flatMap(({ texts }) => texts.map(({ text }) => text.replace(/\s/g, ''))).join('');
const plain = (text: string) => text.replaceAll('\u00a0', ' ');

const MARGIN = 45;
const HEAD = 'Name\tSet\tNummer\tSprache\tVariante\tZustand\tStückzahl\tPreis\tWert';
/** Everything between the title at the top and the foot. */
const bodyOf = ({ height, texts }: PrintedPage): PrintedText[] => texts.filter(({ y }) => y > 40 && y < height - 40);
const allGroups = (groups: readonly Group[]): Group[] => groups.flatMap((g) => [g, ...allGroups(g.children)]);

test('the first page has the figures of the report', async () => {
  const rows = sampleRows(200);
  const { lines, report } = await print(rows, { groupBy: ['game', 'set'] });
  const { value, pieces, distinct, withoutPrice, estimated, paid, paidPieces } = report.totals;
  const text = lines[0]!.join('\n');
  expect(lines[0]!.slice(0, 5)).toEqual([
    'Meine Auswertung',
    'Stand 29.12.2026',
    'Die ganze Sammlung.',
    'Gruppiert nach Spiel, Set. Sortiert nach Wert (absteigend).',
    'Gesamtwert',
  ]);
  expect(lines[0]![5]).toBe(plain(formatMoney(value!)));
  expect(text).toContain(`Karten\t${pieces}, davon ${distinct} verschiedene`);
  expect(text).toContain(`Ohne Preis\t${withoutPrice} Karten, nicht im Gesamtwert`);
  expect(text).toContain(`Geschätzt\t${plain(formatMoney(estimated))} vom Gesamtwert`);
  expect(text).toContain(`Kaufpreis\t${plain(formatMoney(paid!))} für ${paidPieces} Karten`);
  expect(text).toMatch(/Gewinn\t[+-][\d.]+,\d\d € \([+-][\d.]+(,\d)? %\) mit \d+ Karten/);
  // The last line of the table adds up to the same.
  expect(lines.flat()).toContain(`Summe\t${pieces}\t${plain(formatMoney(value!))}`);
});

test('all cards are there, in the order of the report', async () => {
  const { pages, report } = await print(sampleRows(150), { columns: ['number', 'name'] });
  const numbers = pages.flatMap(({ texts }) => texts.filter(({ text }) => /^\d+\/150$/.test(text)));
  expect(numbers.map(({ text }) => text)).toEqual(report.rows.map(({ number }) => number));
});

test('names in every script are printed without a missing glyph', async () => {
  const names: [string, string][] = [
    ['ja', 'リザードンex'],
    ['ko', '모크나이퍼 ex'],
    ['zh-Hans', '喷火龙 VMAX'],
    ['zh-Hant', '噴火龍 VMAX'],
    ['th', 'ลิซาร์ดอน ที่นี่'],
    ['fr', 'Pokémon Évoli œuf'],
  ];
  const rows = names.map(([lang, name], i) => sampleRow({ id: i, lang, name, note: `${name} 🎂 سلام` }));
  const { pages, lines } = await print(
    rows,
    { columns: ['name', 'note'] },
    { title: '모크나이퍼, リザードン, ลิซาร์ดอน' },
  );
  for (const { missing, text } of pages.flatMap(({ texts }) => texts)) expect([text, missing]).toEqual([text, 0]);
  for (const [, name] of names) expect(lines.flat()).toContain(`${name}\t${name} ${UNKNOWN} ${UNKNOWN.repeat(4)}`);
});

describe('pages', () => {
  test('the head of the table and the groups are repeated on every page', async () => {
    const { pages, lines, report } = await print(sampleRows(300), { groupBy: ['lang', 'condition'] });
    const first = lines.findIndex((page) => page.includes('Karten'));
    const last = lines.findIndex((page) => page.some((line) => line.startsWith('Summe\t')));
    expect(last - first).toBeGreaterThan(5);
    for (const page of lines.slice(first, last + 1)) expect(page).toContain(HEAD);
    const labels = new Set(allGroups(report.groups).map(({ label }) => label));
    for (const page of lines.slice(first + 1, last + 1)) {
      expect(page[0]).toBe('Meine Auswertung');
      if (page[1] !== HEAD) for (const label of page[1]!.split(', ')) expect(labels).toContain(label);
    }
    for (const [i, page] of pages.entries()) {
      const foot = page.texts.filter(({ y }) => y > page.height - 40).map(({ text }) => plain(text));
      expect(foot).toEqual([
        'Stand 29.12.2026. Preise: Cardmarket, TCGplayer, eigene Preise. ' +
          'Zeichen: E Eigener Preis, S Schätzung, D Dollarpreis, A Älterer Preis.',
        `Seite ${i + 1} von ${pages.length}`,
      ]);
    }
  });

  test('no heading stands alone at the foot of a page, wherever it falls', async () => {
    const heading = /^(Karten|So sind|Nach |Name\t|\tKarten\t|Marktwert|Zustand und|Ohne Preis|Zeichen)|\d Karten?, /;
    const lastLines = ({ pages }: { pages: PrintedPage[] }) =>
      pages.map((page) => linesOf({ ...page, texts: bodyOf(page) }).at(-1)!);
    const found = lastLines(await print(sampleRows(400), { groupBy: ['game', 'lang', 'set', 'condition'] }));
    // One more group moves everything that follows by one line.
    for (let count = 20; count < 35; count++) {
      const rows = Array.from({ length: count }, (_, id) => sampleRow({ id, name: `Karte ${id}` }));
      found.push(...lastLines(await print(rows, { groupBy: ['name'], columns: ['name', 'value'] })));
    }
    expect(found.length).toBeGreaterThan(60);
    for (const line of found) expect(line).not.toMatch(heading);
  }, 20_000);

  test('nothing is cut off, amounts end at the same edge', async () => {
    for (const columns of [
      DEFAULT_COLUMNS.pdf,
      ['name', 'value'],
      fields.filter(({ can }) => can.column).map(({ id }) => id),
    ]) {
      const { pages } = await print(sampleRows(120), { groupBy: ['set'], columns: [...columns] });
      for (const { width, height, texts } of pages)
        for (const { text, x, y, width: length } of texts) {
          expect(x, text).toBeGreaterThanOrEqual(MARGIN - 0.1);
          expect(x + length, text).toBeLessThanOrEqual(width - MARGIN + 0.1);
          expect(y).toBeGreaterThan(20);
          expect(y).toBeLessThan(height - 15);
        }
    }
    const { pages } = await print(sampleRows(120));
    const amounts = pages.flatMap(({ width, texts }) =>
      texts
        .filter(({ text, x, size }) => text.endsWith('€') && size < 9 && x > width - 90)
        .map((t) => width - t.x - t.width),
    );
    expect(amounts.length).toBeGreaterThan(80);
    for (const distance of amounts) expect(distance).toBeCloseTo(MARGIN, 0);
  });

  test('few columns stand upright, many lie, and those without room go below their card', async () => {
    const sizeOf = async (columns: string[]) => {
      const { pages, lines } = await print(sampleRows(80), { columns });
      return { isUpright: pages[0]!.height > pages[0]!.width, text: lines.flat().join('\n') };
    };
    expect((await sizeOf(['name', 'quantity', 'value'])).isUpright).toBe(true);
    const many = [...DEFAULT_COLUMNS.pdf, 'rarity', 'artist', 'location', 'grading'];
    expect((await sizeOf(many)).isUpright).toBe(false);
    const all = await sizeOf(fields.filter(({ can }) => can.column).map(({ id }) => id));
    expect(all.isUpright).toBe(false);
    expect(all.text).toMatch(/^(.*; )?KP: \d+(;.*)?$/m);
    expect(all.text).toMatch(/\tPreis\tWert(\t|$)/m);
  });
});

test('long names and notes are printed completely, over several pages if necessary', async () => {
  const name = 'Donaudampfschifffahrtsgesellschaftskapitänspatent des Professors mit リザードンのスペシャルアートレア';
  const note = `${'Herkunft der Karte unbekannt, 12.05.1999 getauscht. '.repeat(150)}Ende`;
  const { pages, lines } = await print([sampleRow({ name, note }), sampleRow({ id: 2, name: 'Danach' })], {
    columns: ['name', 'note', 'price'],
    groupBy: ['set'],
  });
  expect(pages.length).toBeGreaterThan(2);
  const nameColumn = pages.map((page) => {
    const end = page.texts.find(({ text }) => text === 'Notiz')?.x ?? 0;
    return { ...page, texts: page.texts.filter(({ x }) => x < end - 1) };
  });
  expect(squeezed(nameColumn)).toContain(name.replaceAll(' ', ''));
  const notes = lines
    .flat()
    .join(' ')
    .match(/Herkunft/g);
  expect(notes).toHaveLength(150);
  expect(squeezed(pages)).toContain('getauscht.Ende');
  expect(lines.at(-1)!.join('\n')).toContain('Danach');
});

test('the overview has value, share, number and the page of every group', async () => {
  const { pages, lines, report } = await print(sampleRows(250), { groupBy: ['game', 'set'] });
  const start = lines.findIndex((page) => page.includes('Karten'));
  const overview = lines.slice(0, start + 1).flat();
  for (const { label, totals, shareOfAll } of allGroups(report.groups)) {
    const value = totals.value === null ? 'kein Preis' : plain(formatMoney(totals.value));
    const line = overview.find((text) => text.startsWith(`${label}\t${totals.pieces}\t${value}\t`));
    const [, share, page] = /\t([^\t]+)\t(\d+)$/.exec(line!)!;
    if (shareOfAll! > 0.001) expect(Number.parseFloat(share!.replace(',', '.'))).toBeCloseTo(shareOfAll! * 100, 0);
    // The page really has the heading of this group.
    const missing = totals.withoutPrice > 0 && totals.value !== null ? `, davon ${totals.withoutPrice} ohne Preis` : '';
    expect(lines[Number(page) - 1]).toContain(`${label}\t${cardsText(totals.pieces)}${missing}, ${value}`);
  }
  expect(pages.length).toBeGreaterThan(3);
});

test('groups have the same sums as on the screen', async () => {
  const { config } = READY_REPORTS.find(({ id }) => id === 'kaeufe')!;
  const { lines, report } = await print(sampleRows(200), config);
  const text = lines.flat();
  expect(text).toContain('Karten\tKaufpreis gesamt\tGewinn\tWert\tAnteil am Gesamtwert\tSeite');
  const month = report.groups.find(({ totals }) => totals.withoutPrice > 0 && totals.gain && totals.distinct > 1)!;
  const { pieces, distinct, value, paid, gain, withoutPrice } = month.totals;
  const [spent, earned, worth] = [formatMoney(paid!), formatChange(gain!), formatMoney(value!)].map(plain);
  expect(text.some((line) => line.startsWith(`${month.label}\t${pieces}\t${spent}\t${earned}\t${worth}\t`))).toBe(true);
  expect(text).toContain(`${month.label}\t${pieces} Karten, davon ${withoutPrice} ohne Preis, ${worth}`);
  expect(text).toContain(`Summe ${month.label}\t${pieces}\t${spent}\t${worth}\t${earned}`);
  expect(distinct).toBeGreaterThan(1);
  // One card is its own sum.
  const single = report.groups.find(({ rows }) => rows.length === 1);
  if (single) expect(text.join('\n')).not.toContain(`Summe ${single.label}\t`);
  expect(text.some((line) => line.startsWith('Gesamtsumme\t'))).toBe(true);
});

test('without other sums than number and value, the heading of a group already says it all', async () => {
  const { lines } = await print(sampleRows(60), { groupBy: ['lang'] });
  expect(lines.flat().filter((line) => line.startsWith('Summe')).length).toBe(1);
});

describe('the last section', () => {
  const price = (changes: Partial<PriceInfo>): PriceInfo => ({ ...sampleRow().price, ...changes });

  test('names rule, sources and days, and how many cards every mark concerns', async () => {
    const rows = [
      sampleRow({ id: 1, quantity: 2, price: price({ origin: 'own' }) }),
      sampleRow({ id: 2, quantity: 3, price: price({ flags: ['estimate', 'old'], day: '2026-10-01' }) }),
      sampleRow({ id: 3, price: price({ origin: 'tcgplayer', day: '2026-12-28' }) }),
      sampleRow({ id: 4, price: price({ value: null, origin: null, day: null, flags: ['offer'] }) }),
      sampleRow({ id: 5, price: price({ flags: ['held'] }), condition: 'EX' }),
      sampleRow({ id: 6, price: price({ flags: ['shared'] }) }),
    ];
    const { lines } = await print(rows);
    const text = lines.flat().join('\n').replaceAll('\n', ' ');
    expect(text).toContain('So sind die Werte entstanden Marktwert Als Marktwert gilt der mittlere von drei Werten');
    expect(text).toContain('Die Marktpreise sind vom 28.12.2026 bis 29.12.2026.');
    expect(text).toContain('unterscheiden weder den Zustand einer Karte noch die westliche Sprache.');
    expect(text).toContain(
      'Für 1 Karte ist kein Preis bekannt. Sie zählt bei den Karten mit, aber nicht im Gesamtwert.',
    );
    expect(text).toContain('E 2 Karten\tEigener Preis.'.replace('E ', 'E\t'));
    expect(text).toContain('S\t3 Karten\tSchätzung.');
    expect(text).toContain('D\t1 Karte\tDollarpreis.');
    expect(text).toContain('A\t3 Karten\tÄlterer Preis.');
    expect(text).toContain('P\t1 Karte\tPreissprung.');
    expect(text).toContain('G\t1 Karte\tEin Preis für alle Auflagen. Der Marktplatz unterscheidet sie nicht.');
    expect(text).not.toContain('abgezogen');
  });

  test('tells what was deducted for the condition, when something was', async () => {
    const rows = [
      sampleRow({ id: 1, condition: 'NM' }),
      sampleRow({ id: 2, condition: 'GD' }),
      sampleRow({ id: 3, condition: 'PO', grader: 'PSA', grade: '1' }),
      sampleRow({ id: 4, condition: 'PL', price: price({ origin: 'own' }) }),
    ];
    const factors = { on: true, percent: DEFAULT_FACTORS };
    const text = (await print(rows, {}, { factors })).lines.flat().join(' ');
    expect(text).toContain('Vom Marktwert zählen: Good 65 %.');
    expect((await print(rows.slice(0, 1), {}, { factors })).lines.flat().join(' ')).not.toContain('abgezogen');
  });

  test('says nothing about signs that do not occur', async () => {
    const { lines } = await print([sampleRow()]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('Zeichen hinter den Preisen');
    expect(lines[0]!.at(-1)).toBe('Stand 29.12.2026. Preise: Cardmarket.\tSeite 1 von 1');
  });
});

describe('with sealed products', () => {
  const none: PriceInfo = { value: null, origin: null, day: null, flags: [] };
  const box = sampleProduct({ id: 3, paid: 5000 });
  const opened = sampleProduct({ id: 4, product: 'display', condition: 'OPENED', price: none });
  const cards = [sampleRow({ id: 1, quantity: 2, paid: 300 }), sampleRow({ id: 2, variantKey: 'holo' })];
  const textOf = async (...args: Parameters<typeof print>) => (await print(...args)).lines.flat().map(plain);

  test('cards and products have a line each, with number and value', async () => {
    const text = await textOf([...cards, box, opened], { groupBy: ['lang'] });
    for (const line of [
      '75,00 €',
      'Karten\t15,00 € für 3 Stück, davon 1 verschiedene',
      'Produkte\t60,00 € für 2 Stück',
      'Ohne Preis\t1 Stück, nicht im Gesamtwert',
      'Kaufpreis\t56,00 € für 3 Stück',
      'Gewinn\t+14,00 € (+25 %) mit 3 Stück',
      '\tStück\tWert\tAnteil am Gesamtwert\tSeite'.trimStart(),
      'Karten und Produkte',
      'Deutsch\t3 Karten und 2 Produkte, davon 1 ohne Preis, 75,00 €',
    ])
      expect(text).toContain(line);
    expect(text.join('\n')).toContain('Top-Trainer-Box\tVersiegelt\t1\t60,00 €\t60,00 €');
    expect(text.join('\n')).toContain('Display\tGeöffnet\t1\tkein Preis\tkein Preis');
  });

  test('the last section says what the price of a product is one for', async () => {
    const factors = { on: true, percent: DEFAULT_FACTORS };
    const damaged = sampleProduct({ id: 5, condition: 'DAMAGED' });
    const text = (await textOf([...cards, damaged, opened], {}, { factors })).join(' ');
    expect(text).toContain('unterscheiden weder den Zustand einer Karte noch die westliche Sprache.');
    expect(text).toContain(
      'Bei Produkten gilt der Preis für versiegelte Ware in jeder Sprache. Ein geöffnetes Produkt zählt deshalb nur mit einem eigenen Preis.',
    );
    expect(text).toContain('Vom Marktwert zählen: Versiegelt mit Schäden 80 %.');
    expect(text).toContain(
      'Für 1 Stück ist kein Preis bekannt. Es zählt bei der Stückzahl mit, aber nicht im Gesamtwert.',
    );
  });

  test('a report of products alone does not speak of cards', async () => {
    const text = await textOf([box, sampleProduct({ id: 4, price: { ...box.price, origin: 'own' } })]);
    expect(text).toContain('Produkte\t2, davon 1 verschiedene');
    expect(text).toContain('Produkte');
    expect(text.join('\n')).toContain('E\t1 Stück\tEigener Preis. Er wurde von Hand eingetragen');
    expect(text.join('\n')).not.toContain('Karte');
  });

  test('a report of products alone that has none says that', async () => {
    const filters: ReportConfig['filters'] = [{ field: 'kind', op: 'in', values: ['product'] }];
    expect(await textOf([], { filters })).toContain('Zu dieser Auswertung gehört kein Produkt.');
  });
});

test('a report without a card says so', async () => {
  const { lines } = await print([], { groupBy: ['set'], search: 'Glurak' });
  expect(lines).toEqual([
    [
      'Meine Auswertung',
      'Stand 29.12.2026',
      'Ein Teil der Sammlung. Suche: „Glurak“.',
      'Gruppiert nach Set. Sortiert nach Wert (absteigend).',
      'Zu dieser Auswertung gehört keine Karte.',
      'Stand 29.12.2026.\tSeite 1 von 1',
    ],
  ]);
});

test('the history is drawn with its amounts and days as soon as there are two of them', async () => {
  const point = (day: string, value: number) => ({ day, value, quantity: 1, withoutPrice: 0 });
  const textWith = async (history: PdfTask['history']) =>
    (await print([sampleRow()], {}, { history })).lines.flat().join('\n');
  const drawn = await textWith([point('2026-12-01', 98_000), point('2026-12-29', 123_400)]);
  expect(drawn).toContain('Wertverlauf');
  expect(drawn).toMatch(/01\.12\.2026\t29\.12\.2026/);
  expect(drawn).toContain('1.000 €');
  expect(await textWith([point('2026-12-29', 500)])).not.toContain('Wertverlauf');
  expect(await textWith([point('2026-12-01', 0), point('2026-12-29', 0)])).not.toContain('Wertverlauf');
});
