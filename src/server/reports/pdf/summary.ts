import { formatCount, kindsText, unitsText } from '#shared/counts.ts';
import { formatDay } from '#shared/days.ts';
import { formatChange, formatMoney } from '#shared/money.ts';
import type { Phrase } from '#shared/report/describe.ts';
import { isNumeric, type ReportField, type Totals } from '#shared/report/field.ts';
import type { ReportResult } from '#shared/report/run.ts';
import { totalsByKind } from '#shared/report/totals.ts';
import { ascent, COLORS, type Paper, type Span, STYLES } from './paper.ts';
import type { PdfTask } from './task.ts';

const percent = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });

/** What the report contains and how it is ordered. */
const sentencesOf = (phrases: readonly Phrase[]): string[] => {
  const sentence = (...parts: Phrase['part'][]) =>
    phrases.flatMap(({ part, text }) => (parts.includes(part) ? [`${text}.`] : [])).join(' ');
  const chosen = sentence('search', 'filter');
  const order = sentence('group', 'sort');
  return [chosen ? `Ein Teil der Sammlung. ${chosen}` : 'Die ganze Sammlung.', ...(order ? [order] : [])];
};

/** Head of the first page: what this is, of which day and what it contains. */
export const writeTitle = (paper: Paper, { title, day, phrases }: PdfTask): void => {
  paper.flow(title, STYLES.title);
  paper.line(paper.y + 5, COLORS.rule, 1.4);
  paper.y += 14;
  for (const line of [`Stand ${formatDay(day)}`, ...sentencesOf(phrases)]) paper.flow(line, STYLES.soft);
  paper.y += 14;
};

/** Columns whose total has a line of its own. */
const TOLD = ['quantity', 'value', 'paidTotal', 'gain', 'gainPercent'];

const totalOf = (field: ReportField, totals: ReportResult['totals']): string | null => {
  const total = isNumeric(field) && !TOLD.includes(field.id) ? field.total?.(totals) : null;
  return isNumeric(field) && typeof total === 'number' ? field.format(total) : null;
};

const differentText = ({ pieces, distinct }: Totals): string =>
  pieces === distinct ? '' : `, davon ${formatCount(distinct)} verschiedene`;

const valueText = (part: Totals): string => {
  const value = part.value === null ? 'kein Preis' : formatMoney(part.value);
  return `${value} für ${formatCount(part.pieces)} Stück${differentText(part)}`;
};

/** How many there are, and for cards and products together also what each of them is worth. */
const contentsOf = ({ rows, totals }: ReportResult): [string, string][] => {
  if (totals.cards === 0 || totals.products === 0)
    return [[kindsText(totals), `${formatCount(totals.pieces)}${differentText(totals)}`]];
  const { card, product } = totalsByKind(rows);
  return [
    ['Karten', valueText(card)],
    ['Produkte', valueText(product)],
  ];
};

const figuresOf = (report: ReportResult): [string, string][] => {
  const { totals, columns } = report;
  const { withoutPrice, estimated, paid, paidPieces, gain, gainPieces, gainPercent } = totals;
  const figures: [string, string][] = [
    ...contentsOf(report),
    ['Ohne Preis', withoutPrice === 0 ? 'keine' : `${unitsText(withoutPrice, totals)}, nicht im Gesamtwert`],
  ];
  if (estimated > 0) figures.push(['Geschätzt', `${formatMoney(estimated)} vom Gesamtwert`]);
  if (paid !== null) figures.push(['Kaufpreis', `${formatMoney(paid)} für ${unitsText(paidPieces, totals)}`]);
  if (gain !== null) {
    const share = gainPercent === null ? '' : ` (${percent.format(gainPercent)}\u00a0%)`;
    figures.push(['Gewinn', `${formatChange(gain)}${share} mit ${unitsText(gainPieces, totals)}`]);
  }
  for (const field of columns) {
    const total = totalOf(field, totals);
    if (total) figures.push([field.label, total]);
  }
  return figures;
};

/** Total value and the other figures of the whole report, on the ruling of an index card. */
export const writeFigures = (paper: Paper, report: ReportResult, span: Span): void => {
  const { value } = report.totals;
  paper.flow('Gesamtwert', STYLES.soft, span);
  paper.flow(value === null ? 'kein Preis' : formatMoney(value), STYLES.hero, span);
  paper.y += 6;
  const figures = figuresOf(report);
  const left = span.left + Math.max(...figures.map(([name]) => paper.type.width(name, STYLES.soft))) + 16;
  for (const [name, figure] of figures) {
    paper.line(paper.y, COLORS.ruling, 0.6, span);
    paper.y += 3;
    paper.type.write(name, span.left, paper.y + ascent(STYLES.soft), STYLES.soft);
    paper.flow(figure, STYLES.text, { left, right: span.right });
    paper.y += 3;
  }
  paper.line(paper.y, COLORS.ruling, 0.6, span);
};
