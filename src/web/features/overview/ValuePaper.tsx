import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { HistoryPoint, ValueChange } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { formatCount, piecesText, unitsText } from '#shared/counts.ts';
import { addDays, type Day, dayOf, formatDay } from '#shared/days.ts';
import { type Cents, formatChange } from '#shared/money.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { defaultConfig, READY_REPORTS } from '#shared/report/defaults.ts';
import type { Totals } from '#shared/report/field.ts';
import { withKind } from '#shared/report/kind.ts';
import { estimateText, totalsByKind, totalsOf } from '#shared/report/totals.ts';
import { messageOf } from '../../app/api.ts';
import { pointsSince, RANGES, type Range } from '../../app/history.ts';
import { historyQuery, statusQuery, valueChangeQuery } from '../../app/queries.ts';
import { usePreference, useWide } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { HistoryChart } from '../../ui/chart/HistoryChart.tsx';
import { HeroAmount } from '../../ui/HeroAmount.tsx';
import { Link } from '../../ui/Link.tsx';
import { TabbedPaper } from '../../ui/Paper.tsx';
import { Amount, Change } from '../../ui/Price.tsx';
import { Waiting } from '../../ui/states.tsx';
import { reportPath } from '../reports/link.ts';
import { pricesFrom } from '../settings/when.ts';
import css from './OverviewScreen.module.css';

const withoutPrice = READY_REPORTS.find(({ id }) => id === 'ohne-preis')!;

/** What the change is made of, unless the prices are behind all of it: cards that came and went are no gain. */
const partsOf = ({ byPrices, byPieces, byEdits }: ValueChange): string[] => {
  const parts = [`Preise ${formatChange(byPrices)}`];
  if (byPieces !== 0) parts.push(`Zu- und Abgänge ${formatChange(byPieces)}`);
  if (byEdits !== 0) parts.push(`Korrekturen ${formatChange(byEdits)}`);
  return parts.length > 1 ? parts : [];
};

/** The change since the first day shown. */
const SinceStart = ({ start, value, from }: { start: HistoryPoint; value: Cents; from: Day }) => {
  const { data: parts } = useQuery(valueChangeQuery(start.day));
  const change = value - start.value;
  // After a change of the collection the old parts do not add up to the new sum.
  const isCurrent = parts !== undefined && parts.byPrices + parts.byPieces + parts.byEdits === change;
  return (
    <>
      <Change cents={change} percent={start.value > 0 ? change / start.value : null} />
      {start.day > from && `seit ${formatDay(start.day)}`}
      <span className={css.parts}>
        {isCurrent &&
          partsOf(parts).map((part, i, { length }) => <span key={part}>{`${part}${i < length - 1 ? ',' : ''}`}</span>)}
      </span>
    </>
  );
};

interface SinceProps {
  points: readonly HistoryPoint[];
  totals: Totals;
  range: Range;
  from: Day;
}

const Since = ({ points, totals, range, from }: SinceProps) => {
  const [start] = points;
  if (range !== 'all')
    return (
      start && start.day !== points.at(-1)!.day && <SinceStart start={start} value={totals.value ?? 0} from={from} />
    );
  if (totals.gain === null || totals.gainPieces === 0) return start && <>seit {formatDay(start.day)}</>;
  return (
    <>
      <Change cents={totals.gain} percent={totals.gainPercent === null ? null : totals.gainPercent / 100} />
      gegenüber dem Kaufpreis von {unitsText(totals.gainPieces, totals)}
    </>
  );
};

/** What the cards and the products have of the total. Each leads to an evaluation of its own. */
const Shares = ({ rows }: { rows: readonly CollectionRow[] }) => {
  const wide = useWide();
  const { card, product } = useMemo(() => totalsByKind(rows), [rows]);
  const report = (changes: Partial<ReportConfig>) => ({ ...defaultConfig(wide ? 'desktop' : 'phone'), ...changes });
  return (
    <p className={css.shares}>
      <Link to={reportPath(withKind(report({ groupBy: ['set'] }), 'card'))}>
        Karten <Amount cents={card.value} />
      </Link>
      <Link to={reportPath(withKind(report({ groupBy: ['product'] }), 'product'))}>
        Produkte <Amount cents={product.value} />
      </Link>
    </p>
  );
};

export const ValuePaper = ({ rows }: { rows: readonly CollectionRow[] }) => {
  const [range, setRange] = usePreference<Range>('overview-range', '90');
  const { data: history, error, refetch } = useQuery(historyQuery(null));
  const { data: status } = useQuery(statusQuery);
  const totals = useMemo(() => totalsOf(rows), [rows]);
  const estimate = estimateText(totals);
  const today = dayOf(new Date());
  const from = range === 'all' ? '0000-01-01' : addDays(today, -Number(range));
  const points = useMemo(() => pointsSince(history ?? [], from), [history, from]);

  return (
    <TabbedPaper tabs={RANGES} active={range} onSelect={setRange} label="Zeitraum">
      <div className={css.value}>
        <HeroAmount cents={totals.value} />
        <p className={css.since}>
          <Since points={points} totals={totals} range={range} from={from} />
        </p>
        {totals.cards > 0 && totals.products > 0 && <Shares rows={rows} />}
      </div>
      <div className={css.history}>
        {points.length > 1 ? (
          <HistoryChart points={points} label="Wert der Sammlung" />
        ) : history ? (
          <p className={css.noChart}>
            Der Verlauf beginnt heute. Ab morgen steht hier eine Linie, jeden Tag ein Stück mehr.
          </p>
        ) : error ? (
          <div className={css.noChart} role="alert">
            <p>Der Verlauf ließ sich nicht laden. {messageOf(error)}</p>
            <Button kind="plain" onClick={() => void refetch()}>
              Erneut versuchen
            </Button>
          </div>
        ) : (
          <Waiting />
        )}
      </div>
      <p className={css.foot}>
        <span>
          {piecesText(totals)}
          {totals.withoutPrice > 0 && (
            <>
              , <Link to={reportPath(withoutPrice.config)}>{formatCount(totals.withoutPrice)} ohne Preis</Link>
            </>
          )}
          {estimate && <span className={css.estimate}>{estimate}</span>}
        </span>
        {/* An empty line keeps the place until the server has answered. */}
        <span>{(status && pricesFrom(status.games)) ?? '\u00a0'}</span>
      </p>
    </TabbedPaper>
  );
};
