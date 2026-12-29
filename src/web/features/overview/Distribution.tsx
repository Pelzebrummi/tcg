import { useMemo } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { formatMoney } from '#shared/money.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { defaultConfig } from '#shared/report/defaults.ts';
import { reportFields } from '#shared/report/fields.ts';
import { runReport } from '#shared/report/run.ts';
import { useGames } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { usePreference, useWide } from '../../app/screen.ts';
import { BarList } from '../../ui/chart/BarList.tsx';
import { List, Row } from '../../ui/List.tsx';
import { TabbedPaper } from '../../ui/Paper.tsx';
import { reportPath } from '../reports/link.ts';

/** What to split by, and by what the parts are split when one of them is opened. */
const SPLITS = [
  { id: 'set', label: 'Sets', next: 'rarity' },
  { id: 'lang', label: 'Sprachen', next: 'set' },
  { id: 'rarity', label: 'Seltenheit', next: 'set' },
  { id: 'game', label: 'Spiele', next: 'set' },
] as const;
type Split = (typeof SPLITS)[number]['id'];

const count = new Intl.NumberFormat('de-DE');

/** Where the value sits. Every bar opens the evaluation of its part. */
export const Distribution = ({ rows }: { rows: readonly CollectionRow[] }) => {
  const games = useGames();
  const wide = useWide();
  const [active, setActive] = usePreference<Split>('overview-split', 'set');
  const config = useMemo<ReportConfig>(
    () => ({ ...defaultConfig(wide ? 'desktop' : 'phone'), groupBy: [active] }),
    [active, wide],
  );
  const { groups } = useMemo(() => runReport(rows, config, reportFields(games)), [rows, config, games]);
  const shown = groups.slice(0, wide ? 12 : 6);
  const { next } = SPLITS.find(({ id }) => id === active)!;

  return (
    <TabbedPaper tabs={SPLITS} active={active} onSelect={setActive} label="Wert aufteilen nach">
      <BarList
        bars={shown.map(({ key, label, totals }) => ({
          id: key,
          label,
          value: totals.value ?? 0,
          text: totals.value === null ? 'kein Preis' : formatMoney(totals.value),
          detail: `${count.format(totals.pieces)} St.`,
        }))}
        onSelect={(key) => {
          const { filter } = groups.find((group) => group.key === key)!;
          router.push(reportPath({ ...config, filters: [filter], groupBy: [next] }));
        }}
      />
      {groups.length > shown.length && (
        <List>
          <Row title={`Alle ${count.format(groups.length)} anzeigen`} to={reportPath(config)} />
        </List>
      )}
    </TabbedPaper>
  );
};
