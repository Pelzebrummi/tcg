import type { HistoryPoint } from '#shared/api.ts';
import { dayNumber, formatDay } from '#shared/days.ts';
import { type Cents, formatMoney } from '#shared/money.ts';
import { ascent, COLORS, lineHeight, type Paper, type Span, STYLES } from './paper.ts';
import type { Style } from './typesetter.ts';

const PLOT = 104;
const AMOUNT: Style = { face: 'label', size: 8, color: COLORS.soft };
const whole = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/** Round amounts from below the lowest to above the highest value, three to six of them. */
export const rulingFor = (values: readonly Cents[]): Cents[] => {
  const low = Math.min(...values);
  const high = Math.max(...values);
  // The scale does not start at zero, so it spans at least 6 % of the value. Otherwise every change would look large.
  const spread = Math.max(high - low, high * 0.06, 10);
  const power = 10 ** Math.floor(Math.log10(spread / 3));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((size) => size >= spread / 3)!);
  const first = Math.max(0, Math.floor((low + high - spread) / 2 / step));
  const last = Math.ceil((low + high + spread) / 2 / step);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
};

/** Value over time, drawn like in the app: a pen line on the blue ruling of an index card. Needs two points. */
export const writeChart = (paper: Paper, points: readonly HistoryPoint[], span: Span): void => {
  const { doc, type } = paper;
  paper.flow('Wertverlauf', STYLES.soft, span);

  const first = points[0]!;
  const last = points.at(-1)!;
  const ruling = rulingFor(points.map(({ value }) => value));
  const [lowest, highest] = [ruling[0]!, ruling.at(-1)!];
  const inCents = ruling[1]! - lowest < 100;
  const amounts = ruling.map((value) => (inCents ? formatMoney(value) : whole.format(value / 100)));
  const left = span.left + Math.max(...amounts.map((amount) => type.width(amount, AMOUNT))) + 6;
  const { right } = span;
  const bottom = paper.y + 8 + PLOT;
  const start = dayNumber(first.day);
  const x = ({ day }: HistoryPoint) =>
    left + ((dayNumber(day) - start) / (dayNumber(last.day) - start)) * (right - left - 3);
  const y = (value: Cents) => bottom - ((value - lowest) / (highest - lowest)) * PLOT;
  const trace = () => {
    doc.moveTo(x(first), y(first.value));
    for (const point of points.slice(1)) doc.lineTo(x(point), y(point.value));
    return doc;
  };

  for (const [i, value] of ruling.entries()) {
    paper.line(y(value), COLORS.ruling, 0.6, { left, right });
    paper.writeLeftOf(amounts[i]!, left - 6, y(value) + 2.8, AMOUNT);
  }
  trace().lineTo(x(last), bottom).lineTo(x(first), bottom).fillOpacity(0.07).fill(COLORS.pen).fillOpacity(1);
  trace().lineWidth(1.4).lineJoin('round').lineCap('round').stroke(COLORS.pen);
  doc.circle(x(last), y(last.value), 2.6).fill(COLORS.pen);

  paper.y = bottom + 3;
  const days = paper.y + ascent(STYLES.small);
  type.write(formatDay(first.day), left, days, STYLES.small);
  paper.writeLeftOf(formatDay(last.day), right, days, STYLES.small);
  paper.y += lineHeight(STYLES.small);
};
