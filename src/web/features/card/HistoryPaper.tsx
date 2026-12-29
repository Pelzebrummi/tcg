import { addDays, type Day, dayOf, formatDay } from '#shared/days.ts';
import { pointsSince, RANGES, type Range, type ValuePoint } from '../../app/history.ts';
import { usePreference } from '../../app/screen.ts';
import { HistoryChart } from '../../ui/chart/HistoryChart.tsx';
import { Paper, TabbedPaper } from '../../ui/Paper.tsx';
import { Change } from '../../ui/Price.tsx';
import css from './HistoryPaper.module.css';

export interface HistoryPaperProps {
  title: string;
  /** Oldest first. Undefined while they are on their way. */
  points: readonly ValuePoint[] | undefined;
  /** steps: only changes are recorded, and a value lasts until the next one. */
  shape: 'line' | 'steps';
  /** Day up to which the last value lasts. */
  until?: Day;
}

/** A value over time with its change. Every history of the app starts on some day, which has to be said. */
export const HistoryPaper = ({ title, points, shape, until }: HistoryPaperProps) => {
  const [range, setRange] = usePreference<Range>('card-range', '90');
  if (points && points.length < 2) {
    return (
      points[0] && (
        <Paper title={title} padded>
          <p className={css.hint}>
            Der Verlauf beginnt am {formatDay(points[0].day)}. Ab dem nächsten Tag steht hier eine Linie.
          </p>
        </Paper>
      )
    );
  }
  const shown = pointsSince(points ?? [], range === 'all' ? '0000-01-01' : addDays(dayOf(new Date()), -Number(range)));
  const [first] = shown;
  const last = shown.at(-1);
  return (
    <TabbedPaper tabs={RANGES} active={range} onSelect={setRange} label="Zeitraum">
      <header className={css.head}>
        <h2>{title}</h2>
        {/* With another number of pieces the difference would be no gain. */}
        {first && last && first.quantity === last.quantity && (
          <Change cents={last.value - first.value} percent={(last.value - first.value) / first.value} />
        )}
      </header>
      <div className={css.chart}>
        {first && <HistoryChart points={shown} label={title} shape={shape} until={until} />}
      </div>
    </TabbedPaper>
  );
};
