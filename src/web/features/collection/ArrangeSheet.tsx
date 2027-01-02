import { CaretLineDownIcon } from '@phosphor-icons/react/CaretLineDown';
import { CaretLineUpIcon } from '@phosphor-icons/react/CaretLineUp';
import { ColumnsIcon } from '@phosphor-icons/react/Columns';
import { ListChecksIcon } from '@phosphor-icons/react/ListChecks';
import type { CollectionRow } from '#shared/card.ts';
import { useWide } from '../../app/screen.ts';
import { Field, Fields, Segmented, Select } from '../../ui/fields.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Sheet, type SheetControl } from '../../ui/Sheet.tsx';
import { useReportFields } from '../filter/filters.ts';
import css from './ArrangeSheet.module.css';
import { type Arrangement, DIVISIONS, ordersFor, usualSort } from './arrange.ts';
import { ColumnsPage } from './ColumnsPage.tsx';

export interface ArrangeSheetProps {
  /** const sheet = useSheet<ArrangePage>('ansicht'); sheet.open('start') */
  sheet: SheetControl<ArrangePage>;
  /** The whole collection. */
  rows: readonly CollectionRow[];
  hasProducts: boolean;
  arrangement: Arrangement;
  onArrange: (changes: Partial<Arrangement>) => void;
  onChoose: () => void;
  /** Whether every group is folded. */
  isFolded: boolean;
  onFoldAll: (fold: boolean) => void;
}
export type ArrangePage = 'start' | 'columns';

const Start = (props: ArrangeSheetProps) => {
  const { sheet, hasProducts, arrangement, onArrange, onChoose, isFolded, onFoldAll } = props;
  const wide = useWide();
  const fields = useReportFields();
  const { view, groupBy, sort } = arrangement;
  // The table can also be sorted by any of its columns.
  const usual = ordersFor(hasProducts);
  const other = usual.some(({ id }) => id === sort.field) ? undefined : fields.find(({ id }) => id === sort.field);
  const orders = [
    ...usual,
    ...(other ? [{ id: other.id, label: other.label, desc: 'Absteigend', asc: 'Aufsteigend' }] : []),
  ];
  const order = orders.find(({ id }) => id === sort.field) ?? orders[0]!;
  return (
    <div className={css.page}>
      <Segmented
        label="Darstellung"
        value={view}
        onChange={(next) => onArrange({ view: next })}
        options={[
          { value: 'list', label: wide ? 'Tabelle' : 'Liste' },
          { value: 'pictures', label: 'Bilder' },
        ]}
      />
      <Fields>
        <Field label="Gruppieren nach">
          <Select
            value={groupBy ?? ''}
            onChange={(id) => onArrange({ groupBy: id || null })}
            options={[
              ...DIVISIONS.map(({ id, label }) => ({ value: id, label })),
              { value: '', label: 'Keine Gruppen' },
            ]}
          />
        </Field>
        <Field label="Sortieren nach">
          <Select
            value={order.id}
            onChange={(id) => onArrange({ sort: usualSort(fields.find((field) => field.id === id)!) })}
            options={orders.map(({ id, label }) => ({ value: id, label }))}
          />
        </Field>
        <Field label="Reihenfolge">
          <Select
            value={sort.dir}
            onChange={(dir) => onArrange({ sort: { ...sort, dir } })}
            options={[
              { value: 'desc', label: order.desc },
              { value: 'asc', label: order.asc },
            ]}
          />
        </Field>
      </Fields>
      <Paper>
        <List>
          <Row leading={<ListChecksIcon size={20} />} title="Mehrere auswählen" onClick={onChoose} />
          {groupBy && (
            <Row
              leading={isFolded ? <CaretLineDownIcon size={20} /> : <CaretLineUpIcon size={20} />}
              title={isFolded ? 'Alle Gruppen aufklappen' : 'Alle Gruppen zuklappen'}
              onClick={() => onFoldAll(!isFolded)}
            />
          )}
          {wide && view === 'list' && (
            <Row
              leading={<ColumnsIcon size={20} />}
              title="Spalten"
              value={arrangement.columns.length}
              caret
              onClick={() => sheet.open('columns')}
            />
          )}
        </List>
      </Paper>
    </div>
  );
};

/** How the collection is laid out, and what can be done with all of it. */
export const ArrangeSheet = (props: ArrangeSheetProps) => (
  <Sheet sheet={props.sheet} title={(page) => (page === 'columns' ? 'Spalten' : 'Ansicht')}>
    {(page) =>
      page === 'columns' ? (
        <ColumnsPage
          rows={props.rows}
          columns={props.arrangement.columns}
          onChange={(columns) => props.onArrange({ columns })}
        />
      ) : (
        <Start {...props} />
      )
    }
  </Sheet>
);
