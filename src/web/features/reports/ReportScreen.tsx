import { ChartBarHorizontalIcon } from '@phosphor-icons/react/ChartBarHorizontal';
import { ColumnsIcon } from '@phosphor-icons/react/Columns';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { kindsText } from '#shared/counts.ts';
import type { Kind } from '#shared/products.ts';
import type { FieldId, ReportConfig } from '#shared/report/config.ts';
import { DEFAULT_COLUMNS } from '#shared/report/defaults.ts';
import type { ReportField } from '#shared/report/field.ts';
import { activeFilters, isUnfiltered } from '#shared/report/filter.ts';
import { kindOf } from '#shared/report/kind.ts';
import { type Group, type ReportResult, runReport } from '#shared/report/run.ts';
import { isSame } from '#shared/report/same.ts';
import { useCollection } from '../../app/queries.ts';
import { router, usePlace, useSheet } from '../../app/router.ts';
import { useWide } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { useStartOver } from '../../ui/startOver.ts';
import { EmptyState, ErrorState, Waiting } from '../../ui/states.tsx';
import { type FilterRequest, FilterSheet } from '../filter/FilterSheet.tsx';
import { useReportFields } from '../filter/filters.ts';
import { CardList } from './CardList.tsx';
import { CardTable } from './CardTable.tsx';
import { type FieldsRequest, FieldsSheet } from './FieldsSheet.tsx';
import { GroupList } from './GroupList.tsx';
import { GroupTable } from './GroupTable.tsx';
import { readViewPath, viewPath } from './link.ts';
import { describedName, screenTitle } from './names.ts';
import { ReportActions } from './ReportActions.tsx';
import { ReportControls } from './ReportControls.tsx';
import { ReportHead } from './ReportHead.tsx';
import css from './ReportScreen.module.css';
import { SortSheet } from './SortSheet.tsx';
import { follow, useSavedReports } from './savedReports.ts';
import { Trail } from './Trail.tsx';
import { closeParts, openCards, openGroup, openWithoutPrice, sortBy, type View, withConfig } from './view.ts';

/** The cards of a report and the groups of its first level. The levels below follow when one goes into a group. */
const useReport = (
  rows: readonly CollectionRow[],
  config: ReportConfig,
  fields: readonly ReportField[],
): ReportResult =>
  useMemo(() => {
    const known = (ids: readonly FieldId[], use: 'group' | 'column') =>
      ids.filter((id) => fields.some((field) => field.id === id && field.can[use]));
    const columns = known(config.columns, 'column');
    const shown = {
      ...config,
      groupBy: known(config.groupBy, 'group').slice(0, 1),
      // Where all of them have disappeared, the usual ones take their place, just as in a file.
      columns: columns.length > 0 ? columns : [...DEFAULT_COLUMNS.pdf],
    };
    return runReport(rows, shown, fields);
  }, [rows, config, fields]);

/** One report with everything that changes it. The address holds all of it. */
export const ReportScreen = ({ view }: { view: View }) => {
  const wide = useWide();
  const { below } = usePlace();
  const { rows, isLoaded, error, reload } = useCollection();
  const fields = useReportFields();
  const { reports } = useSavedReports();
  const filterSheet = useSheet<FilterRequest>('filter');
  const fieldsSheet = useSheet<FieldsRequest>('felder');
  const sortSheet = useSheet('sortieren');

  const { config, opened } = view;
  const isWhole = opened.length === 0;
  // From inside a group nobody wants to overwrite the report it belongs to.
  const saved = (isWhole && reports.find(({ id }) => id === view.saved)) || null;
  const isChanged = saved !== null && !isSame(saved.config, config);
  useEffect(() => {
    const newer = saved && follow(saved, config);
    if (newer) router.rename(viewPath(withConfig(view, newer)));
  }, [saved, config, view]);
  const own = useMemo(
    () => ({ title: screenTitle(config, fields, rows), name: describedName(config, fields, rows) }),
    [config, fields, rows],
  );
  /** What the report is called as a whole. */
  const name = view.name ?? saved?.name ?? own.title;
  const labels = opened.map(({ label }) => label);
  const title = labels.at(-1) ?? (isChanged ? `${name} (geändert)` : name);

  // What one taps answers at once, the figures of several thousand cards follow a moment later.
  const shown = useDeferredValue(config);
  const result = useReport(rows, shown, fields);
  const ids = useMemo(
    () => (isUnfiltered(shown, fields) ? null : result.rows.map(({ id }) => id).sort((a, b) => a - b)),
    [result, shown, fields],
  );

  const [cards, setCards] = useState<HTMLDivElement | null>(null);
  // Another column changes neither the cards nor their order.
  useStartOver(cards, JSON.stringify({ ...shown, columns: [] }));

  const change = (next: ReportConfig) => router.rename(viewPath(withConfig(view, next)));
  const open = (next: View) => router.push(viewPath(next));
  const goUp = (depth: number) =>
    router.backTo((path) => readViewPath(path)?.opened.length === depth, viewPath(closeParts(view, depth)));
  const back = isWhole
    ? { to: '/auswertung', label: below.length > 0 && below[0]!.path !== '/auswertung' ? 'Zurück' : 'Auswertung' }
    : { to: viewPath(closeParts(view, opened.length - 1)), label: labels.at(-2) ?? name };

  let content = null;
  if (!isLoaded) content = error ? <ErrorState error={error} onRetry={reload} /> : <Waiting />;
  else if (rows.length === 0) {
    content = (
      <EmptyState
        icon={<ChartBarHorizontalIcon size={44} />}
        title="Noch nichts auszuwerten"
        text="Sobald Karten in deiner Sammlung sind, siehst du hier ihren Wert, geordnet, wie du es brauchst."
        action={<Button onClick={() => router.push('/suchen')}>Karte suchen</Button>}
      />
    );
  } else {
    const { totals, levels } = result;
    const [level] = levels;
    const isMultiple = level?.kind === 'options';
    const kinds = kindsText(totals);
    const single = `Einzelne ${totals.cards > 0 && totals.products > 0 ? 'Einträge' : kinds}`;
    const table = {
      result,
      sort: config.sort,
      onSort: (field: ReportField, add: boolean) => change(sortBy(config, field, add)),
    };
    const openPart = (group: Group) => open(openGroup(view, group, name));
    const columns = (
      <Button
        kind="plain"
        icon={<ColumnsIcon size={18} weight="bold" aria-hidden />}
        onClick={() => fieldsSheet.open({ use: 'column' })}
      >
        Spalten
      </Button>
    );
    content = (
      <>
        {!isWhole && <Trail steps={[name, ...labels]} onOpen={goUp} />}
        {activeFilters(config, fields).length < config.filters.length && (
          <LostFilter
            onRemove={() => change({ ...config, filters: activeFilters(config, fields).map(({ filter }) => filter) })}
          />
        )}
        {result.rows.length === 0 ? (
          <NoCards
            kind={rows.some(({ product }) => product) ? kindOf(shown) : 'card'}
            onReset={() => change({ ...config, search: '', filters: opened.flatMap(({ filter }) => filter ?? []) })}
          />
        ) : (
          <>
            <ReportHead
              name={title}
              result={result}
              ids={ids}
              onWithoutPrice={() => open(openWithoutPrice(view, name))}
            />
            {level ? (
              <Paper
                title={`Nach ${level.label}`}
                aside={
                  <span className={css.tools}>
                    <Button kind="plain" onClick={() => open(openCards(view, name, single))}>
                      {single}
                    </Button>
                    {wide && columns}
                  </span>
                }
              >
                <div ref={setCards} className={css.cards}>
                  {wide ? <GroupTable {...table} onOpen={openPart} /> : <GroupList result={result} onOpen={openPart} />}
                </div>
                {isMultiple && (
                  <p className={css.note}>
                    {`${kinds} mit mehreren Werten zählen in jeder ihrer Gruppen, oben aber nur einmal.`}
                  </p>
                )}
              </Paper>
            ) : (
              <Paper title={kinds} aside={<span className={css.tools}>{columns}</span>}>
                <div ref={setCards} className={css.cards}>
                  {wide ? <CardTable {...table} /> : <CardList result={result} />}
                </div>
              </Paper>
            )}
            <p className={css.source}>
              Cardmarket unterscheidet bei den Preisen weder den Zustand noch die westlichen Sprachen.
              {totals.products > 0 && ' Bei Produkten gelten sie für versiegelte Ware.'}
            </p>
          </>
        )}
      </>
    );
  }

  return (
    <Screen
      title={title}
      back={back}
      actions={
        rows.length > 0 && (
          <ReportActions
            view={view}
            name={isWhole ? (saved?.name ?? own.name) : `${name} (${labels.join(', ')})`}
            saved={saved}
            isChanged={isChanged}
            isEmpty={result.rows.length === 0}
          />
        )
      }
      pinned={
        rows.length > 0 && (
          <ReportControls
            rows={rows}
            config={config}
            onChange={change}
            onFilter={(field) => filterSheet.open({ field })}
            onGroup={() => fieldsSheet.open({ use: 'group' })}
            onSort={() => sortSheet.open(undefined)}
          />
        )
      }
    >
      {content}
      <FilterSheet sheet={filterSheet} rows={rows} config={config} onChange={change} />
      <FieldsSheet sheet={fieldsSheet} rows={rows} config={config} onChange={change} />
      <SortSheet sheet={sortSheet} rows={rows} config={config} onChange={change} />
    </Screen>
  );
};

/** Without the filter the report shows more than it was made for, so that must not go unnoticed. */
const LostFilter = ({ onRemove }: { onRemove: () => void }) => (
  <div className={css.lost}>
    <p>
      Ein Filter dieser Auswertung gilt nicht mehr, weil es die Angabe nicht mehr gibt. Es kann deshalb mehr dabei sein
      als früher.
    </p>
    <Button kind="plain" onClick={onRemove}>
      Filter entfernen
    </Button>
  </div>
);

const NONE: Record<Kind | 'both', { title: string; text: string }> = {
  card: {
    title: 'Keine Karte passt',
    text: 'Auf Suche und Filter dieser Auswertung passt keine Karte deiner Sammlung.',
  },
  product: {
    title: 'Kein Produkt passt',
    text: 'Auf Suche und Filter dieser Auswertung passt kein Produkt deiner Sammlung.',
  },
  both: { title: 'Nichts passt', text: 'Auf Suche und Filter dieser Auswertung passt nichts in deiner Sammlung.' },
};

/** `kind` is what could have been found, null for cards and products. */
const NoCards = ({ kind, onReset }: { kind: Kind | null; onReset: () => void }) => (
  <EmptyState
    {...NONE[kind ?? 'both']}
    icon={<MagnifyingGlassIcon size={40} />}
    action={<Button onClick={onReset}>Filter zurücksetzen</Button>}
  />
);
