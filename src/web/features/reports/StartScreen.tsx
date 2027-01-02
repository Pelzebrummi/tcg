import { PlusIcon } from '@phosphor-icons/react/Plus';
import { TrashIcon } from '@phosphor-icons/react/Trash';
import { useMemo, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { formatCount, shortPiecesText } from '#shared/counts.ts';
import { defaultConfig, READY_REPORTS } from '#shared/report/defaults.ts';
import { filterRows } from '#shared/report/filter.ts';
import { totalsOf } from '#shared/report/totals.ts';
import { useAction } from '../../app/action.ts';
import { useCollection } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { useWide } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Amount } from '../../ui/Price.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { SwipeRow } from '../../ui/SwipeRow.tsx';
import { useReportFields } from '../filter/filters.ts';
import { reportPath, viewPath } from './link.ts';
import { contentsOf } from './names.ts';
import css from './StartScreen.module.css';
import { removeReport, useSavedReports } from './savedReports.ts';
import { viewOf } from './view.ts';

/** The reports the owner has saved, with what their cards are worth today. */
const OwnReports = ({ rows }: { rows: readonly CollectionRow[] }) => {
  const fields = useReportFields();
  const { reports } = useSavedReports();
  const [, run] = useAction();
  const lines = useMemo(
    () =>
      reports.map((report) => ({
        report,
        totals: totalsOf(filterRows(rows, report.config, fields)),
        contents: contentsOf(report.config, fields, rows),
      })),
    [reports, rows, fields],
  );
  return (
    <Paper title="Eigene">
      {lines.length === 0 ? (
        <p className={css.none}>
          Noch keine. Stell eine Auswertung zusammen und speichere sie, dann steht sie hier mit ihrem aktuellen Wert.
        </p>
      ) : (
        <List>
          {lines.map(({ report, totals, contents }) => (
            <li key={report.id} className={css.line}>
              <SwipeRow
                actions={[
                  {
                    label: 'Löschen',
                    icon: <TrashIcon size={22} aria-hidden />,
                    kind: 'danger',
                    run: () => run(() => removeReport(report)),
                  },
                ]}
              >
                <Row
                  as="div"
                  title={report.name}
                  detail={contents}
                  value={
                    rows.length > 0 && (
                      <span className={css.value}>
                        <Amount cents={totals.value} />
                        <small>{shortPiecesText(totals)}</small>
                        {totals.value !== null && totals.withoutPrice > 0 && (
                          <small>{formatCount(totals.withoutPrice)} ohne Preis</small>
                        )}
                      </span>
                    )
                  }
                  to={viewPath(viewOf(report.config, report.id))}
                />
              </SwipeRow>
            </li>
          ))}
        </List>
      )}
    </Paper>
  );
};

const ReadyReports = () => (
  <Paper title="Fertige">
    <List>
      {READY_REPORTS.map(({ id, name, hint, config }) => (
        <Row key={id} title={name} detail={hint} to={reportPath(config)} />
      ))}
    </List>
  </Paper>
);

/** Where every evaluation starts: own reports, ready-made ones and a new one. */
export const StartScreen = () => {
  const wide = useWide();
  const { rows } = useCollection();
  const { isLoaded } = useSavedReports();
  // Own reports that arrive late come second, so that nothing moves away from under the finger.
  const [ownFirst] = useState(isLoaded || wide);
  const create = (
    <Button
      kind="primary"
      wide={!wide}
      icon={<PlusIcon size={18} weight="bold" aria-hidden />}
      onClick={() => router.push(reportPath(defaultConfig(wide ? 'desktop' : 'phone')))}
    >
      Neue Auswertung
    </Button>
  );
  return (
    <Screen title="Auswertung" actions={wide && create}>
      <div className={css.columns}>
        {ownFirst && <OwnReports rows={rows} />}
        <ReadyReports />
        {!ownFirst && isLoaded && <OwnReports rows={rows} />}
      </div>
      {!wide && <div className={css.foot}>{create}</div>}
    </Screen>
  );
};
