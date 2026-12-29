import { cardsText, formatCount } from '#shared/counts.ts';
import { addDays, dayOf } from '#shared/days.ts';
import { formatMoney } from '#shared/money.ts';
import type { Totals } from '#shared/report/field.ts';
import type { ReportResult } from '#shared/report/run.ts';
import { RANGES, type Range } from '../../app/history.ts';
import { usePreference } from '../../app/screen.ts';
import { HeroAmount } from '../../ui/HeroAmount.tsx';
import { TabbedPaper } from '../../ui/Paper.tsx';
import { Change, formatPercent } from '../../ui/Price.tsx';
import { totalFields } from './columns.ts';
import { Figure } from './Figure.tsx';
import css from './ReportHead.module.css';
import { ReportHistory } from './ReportHistory.tsx';

/** What was paid and what became of it. Only cards with a purchase price say something about that. */
const Purchase = ({ totals: { paid, paidPieces, gain, gainPieces, gainPercent } }: { totals: Totals }) => (
  <>
    <div>
      <dt>Kaufpreis</dt>
      <dd>
        {formatMoney(paid!)}
        <small>für {cardsText(paidPieces)}</small>
      </dd>
    </div>
    {gain !== null && (
      <div>
        <dt>Gewinn</dt>
        <dd>
          <span className={css.gain}>
            <Change cents={gain} />
            {gainPercent !== null && gain !== 0 && <span>{formatPercent(gainPercent / 100)}</span>}
          </span>
          <small>bei {cardsText(gainPieces)}</small>
        </dd>
      </div>
    )}
  </>
);

export interface ReportHeadProps {
  /** What the report is called, for screen readers. */
  name: string;
  result: ReportResult;
  /** Ids of the visible entries, null for the whole collection. */
  ids: number[] | null;
  /** Shows only the cards without a price. */
  onWithoutPrice: () => void;
}

/** What the cards of the report are worth together, what they cost and how their value has developed. */
export const ReportHead = ({ name, result: { totals, columns }, ids, onWithoutPrice }: ReportHeadProps) => {
  const [range, setRange] = usePreference<Range>('report-range', '90');
  const from = range === 'all' ? '0000-01-01' : addDays(dayOf(new Date()), -Number(range));
  const others = totalFields(columns).filter(({ id }) => !['paidTotal', 'gain', 'gainPercent'].includes(id));
  return (
    <TabbedPaper tabs={RANGES} active={range} onSelect={setRange} label="Zeitraum des Verlaufs">
      <div className={css.head}>
        <div className={css.figures}>
          <HeroAmount cents={totals.value} />
          <p className={css.count}>
            {cardsText(totals.pieces)}
            {totals.withoutPrice > 0 && (
              <>
                ,{' '}
                {totals.withoutPrice < totals.pieces ? (
                  <button type="button" onClick={onWithoutPrice}>
                    {formatCount(totals.withoutPrice)} ohne Preis
                  </button>
                ) : (
                  'alle ohne Preis'
                )}
              </>
            )}
            {totals.estimated > 0 && (
              <span>
                {totals.estimated === totals.value
                  ? 'Alle Preise sind geschätzt'
                  : `${formatMoney(totals.estimated)} davon sind geschätzt`}
              </span>
            )}
          </p>
          {(totals.paidPieces > 0 || others.length > 0) && (
            <dl className={css.facts}>
              {totals.paidPieces > 0 && <Purchase totals={totals} />}
              {others.map((field) => (
                <div key={field.id}>
                  <dt>{field.label}</dt>
                  <dd>
                    <Figure field={field} value={field.total(totals)} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        <ReportHistory name={name} ids={ids} from={from} />
      </div>
    </TabbedPaper>
  );
};
