import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass';
import { SortAscendingIcon } from '@phosphor-icons/react/SortAscending';
import { SortDescendingIcon } from '@phosphor-icons/react/SortDescending';
import { StackIcon } from '@phosphor-icons/react/Stack';
import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { CollectionRow } from '#shared/card.ts';
import type { FieldId, ReportConfig } from '#shared/report/config.ts';
import { KIND_FIELD } from '#shared/report/kind.ts';
import { useWide } from '../../app/screen.ts';
import { Chip } from '../../ui/Chip.tsx';
import { FilterBar } from '../filter/FilterBar.tsx';
import { useReportFields } from '../filter/filters.ts';
import css from './ReportControls.module.css';
import { ReportSearch } from './ReportSearch.tsx';

export interface ReportControlsProps {
  /** The whole collection. */
  rows: readonly CollectionRow[];
  config: ReportConfig;
  onChange: (config: ReportConfig) => void;
  onFilter: (field: FieldId | null) => void;
  onGroup: () => void;
  onSort: () => void;
}

const QUICK: readonly FieldId[] = ['lang', 'set', 'rarity', 'condition', 'price'];
const WITH_KIND = [KIND_FIELD, ...QUICK];

/** Everything that decides what the report shows, always in reach: search, grouping, order and filters. */
export const ReportControls = ({ rows, config, onChange, onFilter, onGroup, onSort }: ReportControlsProps) => {
  const wide = useWide();
  const fields = useReportFields();
  const [isSearching, setSearching] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const hasSearch = wide || isSearching || config.search !== '';
  const hasProducts = useMemo(() => rows.some(({ product }) => product), [rows]);

  const labelOf = (id: FieldId) => fields.find((entry) => entry.id === id)?.label ?? [];
  const levels = config.groupBy.flatMap(labelOf);
  const order = config.sort.find((key) => fields.some(({ id, can }) => id === key.field && can.sort));
  const OrderIcon = order?.dir === 'asc' ? SortAscendingIcon : SortDescendingIcon;

  const search = () => {
    if (hasSearch && config.search === '') {
      setSearching(false);
      return;
    }
    // Safari only shows the keyboard when the field gets the focus within the tap.
    flushSync(() => setSearching(true));
    field.current?.focus();
  };
  return (
    <div className={css.controls}>
      {hasSearch && (
        <ReportSearch ref={field} value={config.search} onChange={(text) => onChange({ ...config, search: text })} />
      )}
      <FilterBar
        rows={rows}
        config={config}
        onChange={onChange}
        onOpen={onFilter}
        quick={hasProducts ? WITH_KIND : QUICK}
      >
        {!wide && (
          <Chip icon={<MagnifyingGlassIcon size={16} weight="bold" aria-hidden />} onClick={search}>
            <span className="visually-hidden">Suchen</span>
          </Chip>
        )}
        <Chip menu icon={<StackIcon size={16} weight="bold" aria-hidden />} onClick={onGroup}>
          {levels.length === 0 ? (
            'Gruppen'
          ) : (
            <>
              <span className="visually-hidden">Gruppiert nach </span>
              {levels.join(', ')}
            </>
          )}
        </Chip>
        <Chip menu icon={<OrderIcon size={16} weight="bold" aria-hidden />} onClick={onSort}>
          <span className="visually-hidden">Sortiert nach </span>
          {order ? labelOf(order.field) : 'Ordnung'}
        </Chip>
      </FilterBar>
    </div>
  );
};
