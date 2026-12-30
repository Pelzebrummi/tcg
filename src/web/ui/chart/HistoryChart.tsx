import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Day, dayFromNumber, dayNumber, formatDay } from '#shared/days.ts';
import { type Cents, formatMoney } from '#shared/money.ts';
import css from './HistoryChart.module.css';
import { scaleFor } from './scale.ts';

export interface HistoryPoint {
  day: Day;
  value: Cents;
}

export interface HistoryChartProps {
  /** Oldest first, at least one. */
  points: readonly HistoryPoint[];
  /** What the line shows, for screen readers: "Wert der Sammlung". */
  label: string;
  /** steps: a value stays until the next point. For card prices, which are stored only when they change. */
  shape?: 'line' | 'steps';
  height?: number;
  /** Last day of the axis when the last point is older. */
  until?: Day;
}

const TOP = 30;
const BOTTOM = 24;
const RIGHT = 7;
/** Between the amounts and the line. */
const GAP = 8;

const axisMoney = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const shortDay = (day: Day, withYear: boolean) => (withYear ? formatDay(day) : formatDay(day).slice(0, 6));

/**
 * One value over time. The grid is the blue ruling of the index card it is printed on, with the amounts written on
 * the lines. A finger, the mouse or the arrow keys show the value of a day.
 */
export const HistoryChart = ({ points, label, shape = 'line', height = 190, until }: HistoryChartProps) => {
  const box = useRef<HTMLDivElement>(null);
  const amounts = useRef<SVGGElement>(null);
  const [width, setWidth] = useState(0);
  /** Where the line starts: beside the amounts, whose width depends on the text size of the device. */
  const [left, setLeft] = useState(0);
  const [day, setDay] = useState<number | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (amounts.current) setLeft(Math.ceil(amounts.current.getBBox().width) + GAP);
  });

  const data = useMemo(() => points.map((point) => ({ at: dayNumber(point.day), value: point.value })), [points]);
  const scale = useMemo(() => scaleFor(data.map((point) => point.value)), [data]);
  const first = data[0];
  const last = data.at(-1);
  if (!first || !last) return null;

  const end = Math.max(until ? dayNumber(until) : last.at, last.at);
  const span = Math.max(1, end - first.at);
  const isSingle = end === first.at;
  const plot = Math.max(1, width - RIGHT - left);
  const x = (at: number) => left + (isSingle ? plot : ((at - first.at) / span) * plot);
  const y = (value: number) =>
    TOP + (1 - (value - scale.min) / Math.max(1, scale.max - scale.min)) * (height - TOP - BOTTOM);

  let line = `M${x(first.at).toFixed(1)} ${y(first.value).toFixed(1)}`;
  for (const { at, value } of data.slice(1))
    line +=
      shape === 'steps' ? `H${x(at).toFixed(1)}V${y(value).toFixed(1)}` : `L${x(at).toFixed(1)} ${y(value).toFixed(1)}`;
  if (shape === 'steps') line += `H${x(end).toFixed(1)}`;
  const endX = shape === 'steps' ? x(end) : x(last.at);

  /** The value that applied on a day: the nearest point of a line, the latest earlier point of steps. */
  const pointFor = (at: number) => {
    let best = first;
    for (const point of data) {
      const closer = shape === 'steps' ? point.at <= at : Math.abs(point.at - at) <= Math.abs(best.at - at);
      if (closer) best = point;
    }
    return best;
  };
  const shown = day === null ? null : pointFor(day);
  const shownAt = shown && (shape === 'steps' ? day! : shown.at);

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const along = event.clientX - event.currentTarget.getBoundingClientRect().left - left;
    setDay(Math.round(first.at + Math.min(1, Math.max(0, along / plot)) * (end - first.at)));
  };
  const leave = () => setDay(null);
  const move = (event: KeyboardEvent) => {
    const at = data.indexOf(pointFor(day ?? end));
    const target = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: data.length - 1 }[event.key];
    if (event.key === 'Escape') leave();
    if (target === undefined) return;
    event.preventDefault();
    setDay(data[Math.min(data.length - 1, Math.max(0, target))]!.at);
  };

  const years = span > 300;
  const isWhole = scale.ticks.every((tick) => tick % 100 === 0);
  const current = shown ?? last;
  return (
    <div
      ref={box}
      className={css.chart}
      style={{ height }}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={data.length - 1}
      aria-valuenow={data.indexOf(current)}
      aria-valuetext={`${formatDay(dayFromNumber(shownAt ?? last.at))}: ${formatMoney(current.value)}`}
      onPointerDown={follow}
      onPointerMove={follow}
      onPointerLeave={leave}
      onPointerCancel={leave}
      onKeyDown={move}
      onBlur={leave}
    >
      {width > 0 && (
        <svg width={width} height={height} aria-hidden>
          {scale.ticks.map((tick) => (
            <line key={tick} className={css.ruling} x1={0} x2={width} y1={y(tick)} y2={y(tick)} />
          ))}
          {!isSingle && <path className={css.wash} d={`${line}V${height - BOTTOM}H${x(first.at)}Z`} />}
          {!isSingle && <path className={css.line} d={line} />}
          <g ref={amounts}>
            {scale.ticks.map((tick) => (
              <text key={tick} className={css.amount} x={0} y={y(tick) - 4}>
                {isWhole ? axisMoney.format(tick / 100) : formatMoney(tick)}
              </text>
            ))}
          </g>
          {shownAt !== null && shown && (
            <line className={css.cross} x1={x(shownAt)} x2={x(shownAt)} y1={TOP - 6} y2={height - BOTTOM} />
          )}
          <circle className={css.dot} cx={shownAt === null ? endX : x(shownAt)} cy={y(current.value)} r={5} />
          <text className={css.day} x={left} y={height - 6}>
            {isSingle ? '' : shortDay(dayFromNumber(first.at), years)}
          </text>
          <text className={css.day} x={width} y={height - 6} textAnchor="end">
            {shortDay(dayFromNumber(end), years)}
          </text>
        </svg>
      )}
      {shown && shownAt !== null && (
        <div
          className={css.tip}
          style={{ left: Math.min(Math.max(x(shownAt), 72), Math.max(72, width - 72)) }}
          aria-hidden
        >
          <strong>{formatMoney(shown.value)}</strong> {formatDay(dayFromNumber(shownAt))}
        </div>
      )}
    </div>
  );
};
