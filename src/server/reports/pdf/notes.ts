import type { CollectionRow } from '#shared/card.ts';
import { CONDITION_NAMES, CONDITIONS } from '#shared/conditions.ts';
import { cardsText } from '#shared/counts.ts';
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
  const parts = CONDITIONS.filter(
    (condition) => on && percent[condition] !== 100 && reduced.some((row) => row.condition === condition),
  ).map((condition) => `${CONDITION_NAMES[condition]} ${percent[condition]}\u00a0%`);
  if (parts.length === 0) return '';
  return ` Für den Zustand ist in dieser Auswertung etwas abgezogen. Vom Marktwert zählen: ${parts.join(', ')}.`;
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
      text:
        'Die Preise von Cardmarket unterscheiden weder den Zustand einer Karte noch die westliche Sprache. Eine ' +
        `deutsche und eine englische Karte haben also denselben Preis.${deductions(rows, factors)}`,
    },
  ];
  if (totals.withoutPrice > 0)
    paragraphs.push({
      name: 'Ohne Preis',
      text:
        `Für ${cardsText(totals.withoutPrice)} ist kein Preis bekannt. ` +
        `Sie ${totals.withoutPrice === 1 ? 'zählt' : 'zählen'} bei den Karten mit, aber nicht im Gesamtwert.`,
    });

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
    paper.type.write(cardsText(count), paper.left + 14, y, STYLES.text);
    paper.flow(`${name}. ${text}`, STYLES.text, { left: paper.left + 80, right: paper.right });
    paper.y += 2;
  }
};
