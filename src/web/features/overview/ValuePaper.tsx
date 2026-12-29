import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { HistoryPoint } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { addDays, type Day, dayOf, formatDay } from '#shared/days.ts';
import { type Cents, formatChange, formatMoney } from '#shared/money.ts';
import { READY_REPORTS } from '#shared/report/defaults.ts';
import type { Totals } from '#shared/report/field.ts';
import { totalsOf } from '#shared/report/totals.ts';
import { historyQuery } from '../../app/queries.ts';
import { usePreference } from '../../app/screen.ts';
import { HistoryChart } from '../../ui/chart/HistoryChart.tsx';
import { Link } from '../../ui/Link.tsx';
import { TabbedPaper } from '../../ui/Paper.tsx';
import { Change } from '../../ui/Price.tsx';
import { reportPath } from '../reports/link.ts';
import css from './OverviewScreen.module.css';

const RANGES = [
  { id: '30', label: '30 Tage' },
  { id: '90', label: '90 Tage' },
  { id: '365', label: '1 Jahr' },
  { id: 'all', label: 'Alles' },
] as const;
type Range = (typeof RANGES)[number]['id'];

const count = new Intl.NumberFormat('de-DE');
const pieces = (number: number) => `${count.format(number)} ${number === 1 ? 'Karte' : 'Karten'}`;
const withoutPrice = READY_REPORTS.find(({ id }) => id === 'ohne-preis')!;

const sumOf = (rows: readonly CollectionRow[]): Cents =>
  rows.reduce((sum, { price, quantity }) => sum + (price.value ?? 0) * quantity, 0);

/** The points of the last days, starting with the last one before them so the line fills the whole width. */
const pointsSince = (points: readonly HistoryPoint[], from: Day): readonly HistoryPoint[] => {
  const first = points.findIndex(({ day }) => day >= from);
  if (first < 0) return points.slice(-1);
  return points.slice(first);
};

interface SinceProps {
  rows: readonly CollectionRow[];
  points: readonly HistoryPoint[];
  totals: Totals;
  range: Range;
  from: Day;
}

/** The change in one line. New cards are named separately, because they are no gain. */
const Since = ({ rows, points, totals, range, from }: SinceProps) => {
  if (range === 'all') {
    if (totals.gain === null || totals.gainPieces === 0) return points[0] && <>seit {formatDay(points[0].day)}</>;
    return (
      <>
        <Change cents={totals.gain} percent={totals.gainPercent === null ? null : totals.gainPercent / 100} />
        gegenüber dem Kaufpreis von {pieces(totals.gainPieces)}
      </>
    );
  }
  const start = points[0];
  if (!start || start.day === points.at(-1)!.day) return null;
  const change = (totals.value ?? 0) - start.value;
  const added = sumOf(rows.filter(({ addedAt }) => dayOf(new Date(addedAt)) > start.day));
  return (
    <>
      <Change cents={change} percent={start.value > 0 ? change / start.value : null} />
      {start.day > from && `seit ${formatDay(start.day)}`}
      {added > 0 && (
        <span className={css.parts}>
          Neue Karten {formatChange(added)}, vorhandene {formatChange(change - added)}
        </span>
      )}
    </>
  );
};

export const ValuePaper = ({ rows }: { rows: readonly CollectionRow[] }) => {
  const [range, setRange] = usePreference<Range>('overview-range', '90');
  const { data: history, isPending } = useQuery(historyQuery(null));
  const totals = useMemo(() => totalsOf(rows), [rows]);
  const today = dayOf(new Date());
  const from = range === 'all' ? '0000-01-01' : addDays(today, -Number(range));
  const points = useMemo(() => pointsSince(history ?? [], from), [history, from]);
  const priceDay = useMemo(
    () =>
      rows.reduce<Day | null>(
        (latest, { price }) => (price.day && price.day > (latest ?? '') ? price.day : latest),
        null,
      ),
    [rows],
  );

  return (
    <TabbedPaper tabs={RANGES} active={range} onSelect={setRange} label="Zeitraum">
      <div className={css.value}>
        <p className={css.total}>{totals.value === null ? 'kein Preis' : formatMoney(totals.value)}</p>
        <p className={css.since}>
          <Since rows={rows} points={points} totals={totals} range={range} from={from} />
        </p>
      </div>
      {points.length > 1 ? (
        <div className={css.chart}>
          <HistoryChart points={points} label="Wert der Sammlung" />
        </div>
      ) : (
        !isPending && (
          <p className={css.noChart}>
            Der Verlauf beginnt heute. Ab morgen steht hier eine Linie, jeden Tag ein Stück mehr.
          </p>
        )
      )}
      <p className={css.foot}>
        <span>
          {pieces(totals.pieces)}
          {totals.withoutPrice > 0 && (
            <>
              , <Link to={reportPath(withoutPrice.config)}>{count.format(totals.withoutPrice)} ohne Preis</Link>
            </>
          )}
        </span>
        {priceDay && <span>Preise vom {formatDay(priceDay)}</span>}
      </p>
    </TabbedPaper>
  );
};
