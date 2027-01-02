import type { CollectionRow } from '#shared/card.ts';
import { ALL_CONDITIONS, CONDITION_NAMES } from '#shared/conditions.ts';
import { unitsText } from '#shared/counts.ts';
import { formatDay } from '#shared/days.ts';
import type { ReportResult } from '#shared/report/run.ts';
import { MARKS } from './marks.ts';
import { ascent, lineHeight, type Paper, STYLES, writeHeading } from './paper.ts';
import type { PdfTask } from './task.ts';

const fromMarket = ({ price }: CollectionRow): boolean => price.value !== null && price.origin !== 'own';

const priceDays = (rows: readonly CollectionRow[]): string => {
  const current = rows.filter((row) => fromMarket(row) && !row.price.flags.includes('old'));
  const days = current.flatMap(({ price }) => price.day ?? []).sort();
  const [first, last] = [days[0], days.at(-1)];
  if (!first || !last) return '';
  const span = first === last ? formatDay(last) : `${formatDay(first)} bis ${formatDay(last)}`;
  return ` Die Marktpreise sind vom ${span}.`;
};

const deductions = (rows: readonly CollectionRow[], { on, percent }: PdfTask['factors']): string => {
  const reduced = rows.filter((row) => fromMarket(row) && row.grader === null);
  const parts = ALL_CONDITIONS.filter(
    (condition) => on && percent[condition] !== 100 && reduced.some((row) => row.condition === condition),
  ).map((condition) => `${CONDITION_NAMES[condition]} ${percent[condition]}\u00a0%`);
  if (parts.length === 0) return '';
  return ` Für den Zustand ist in dieser Auswertung etwas abgezogen. Vom Marktwert zählen: ${parts.join(', ')}.`;
};

/** What the price of Cardmarket does not tell apart. */
const limits = ({ cards, products }: ReportResult['totals']): string => {
  const ofCards =
    'Die Preise von Cardmarket unterscheiden weder den Zustand einer Karte noch die westliche Sprache. Eine ' +
    'deutsche und eine englische Karte haben also denselben Preis.';
  const ofProducts =
    'Bei Produkten gilt der Preis für versiegelte Ware in jeder Sprache. Ein geöffnetes Produkt zählt deshalb nur ' +
    'mit einem eigenen Preis.';
  return [...(cards > 0 ? [ofCards] : []), ...(products > 0 ? [ofProducts] : [])].join(' ');
};

/** The last section: where the values come from and what the signs behind the prices mean. */
export const writeNotes = (paper: Paper, { rows, totals }: ReportResult, { factors }: PdfTask): void => {
  const paragraphs = [
    {
      name: 'Marktwert',
      text:
        'Als Marktwert gilt der mittlere von drei Werten, die Cardmarket veröffentlicht: Trendpreis, Durchschnitt der ' +
        'letzten 7 Tage und Durchschnitt der letzten 30 Tage. Fehlen sie, zählt der durchschnittliche Verkaufspreis ' +
        'bei Cardmarket, danach der Marktpreis von TCGplayer und zuletzt der letzte bekannte Preis. Reine ' +
        `Angebotspreise zählen nicht.${priceDays(rows)}`,
    },
    {
      name: 'Zustand und Sprache',
      text: `${limits(totals)}${deductions(rows, factors)}`,
    },
  ];
  if (totals.withoutPrice > 0) {
    const isCards = totals.products === 0;
    const they = totals.withoutPrice > 1 ? 'Sie zählen' : isCards ? 'Sie zählt' : 'Es zählt';
    paragraphs.push({
      name: 'Ohne Preis',
      text:
        `Für ${unitsText(totals.withoutPrice, totals)} ist kein Preis bekannt. ` +
        `${they} bei ${isCards ? 'den Karten' : 'der Stückzahl'} mit, aber nicht im Gesamtwert.`,
    });
  }

  writeHeading(paper, 'So sind die Werte entstanden', 60);
  for (const { name, text } of paragraphs) {
    paper.reserve(3 * lineHeight(STYLES.text));
    paper.flow(name, STYLES.figure);
    paper.flow(text, STYLES.text);
    paper.y += 6;
  }

  const marks = MARKS.map((mark) => {
    const marked = rows.filter(({ price }) => price.value !== null && mark.applies(price));
    return { ...mark, count: marked.reduce((sum, { quantity }) => sum + quantity, 0) };
  }).filter(({ count }) => count > 0);
  if (marks.length === 0) return;
  paper.reserve(4 * lineHeight(STYLES.text));
  paper.flow('Zeichen hinter den Preisen', STYLES.figure);
  for (const { sign, name, text, count } of marks) {
    paper.reserve(2 * lineHeight(STYLES.text));
    const y = paper.y + ascent(STYLES.text);
    paper.type.write(sign, paper.left, y, STYLES.figure);
    paper.type.write(unitsText(count, totals), paper.left + 14, y, STYLES.text);
    paper.flow(`${name}. ${text}`, STYLES.text, { left: paper.left + 80, right: paper.right });
    paper.y += 2;
  }
};
