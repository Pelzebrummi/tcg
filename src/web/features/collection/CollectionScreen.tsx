import { useMemo } from 'react';
import { defaultConfig } from '#shared/report/defaults.ts';
import { runReport } from '#shared/report/run.ts';
import { useCollection } from '../../app/queries.ts';
import { useSheet } from '../../app/router.ts';
import { useKept } from '../../app/screen.ts';
import { CardRow } from '../../ui/CardRow.tsx';
import { SearchField } from '../../ui/fields.tsx';
import { List } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Amount } from '../../ui/Price.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { FilterBar } from '../filter/FilterBar.tsx';
import { type FilterRequest, FilterSheet } from '../filter/FilterSheet.tsx';
import { useReportFields } from '../filter/filters.ts';

/** Everything the owner has. */
export default function CollectionScreen() {
  const { rows } = useCollection();
  const fields = useReportFields();
  const [config, setConfig] = useKept('config', defaultConfig('phone'));
  const filter = useSheet<FilterRequest>('filter');
  const report = useMemo(() => runReport(rows, config, fields), [rows, config, fields]);
  return (
    <Screen
      title="Sammlung"
      pinned={
        <>
          <SearchField
            value={config.search}
            onChange={(search) => setConfig({ ...config, search })}
            placeholder="In der Sammlung suchen"
          />
          <FilterBar
            rows={rows}
            config={config}
            onChange={setConfig}
            onOpen={(field) => filter.open({ field })}
            quick={['set', 'lang', 'rarity', 'price']}
          />
        </>
      }
    >
      <Paper>
        <List>
          {report.rows.slice(0, 50).map((row) => (
            <CardRow
              key={row.id}
              card={row}
              detail={row.variant}
              value={<Amount cents={row.price.value} />}
              to={`/sammlung/${row.id}`}
            />
          ))}
        </List>
      </Paper>
      <FilterSheet sheet={filter} rows={rows} config={config} onChange={setConfig} />
    </Screen>
  );
}
