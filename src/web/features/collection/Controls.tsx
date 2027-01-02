import { RowsIcon } from '@phosphor-icons/react/Rows';
import { SquaresFourIcon } from '@phosphor-icons/react/SquaresFour';
import { TableIcon } from '@phosphor-icons/react/Table';
import { type RefObject, useMemo } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import type { FieldId, Filter, ReportConfig } from '#shared/report/config.ts';
import { KIND_FIELD, kindOf } from '#shared/report/kind.ts';
import { useWide } from '../../app/screen.ts';
import { Chip } from '../../ui/Chip.tsx';
import { SearchField } from '../../ui/fields.tsx';
import { FilterBar } from '../filter/FilterBar.tsx';
import { useReportFields } from '../filter/filters.ts';
import { type Arrangement, DIVISIONS, ordersFor } from './arrange.ts';
import css from './Controls.module.css';

const QUICK: readonly FieldId[] = ['set', 'lang', 'rarity', 'price'];
const SWITCHED: readonly FieldId[] = [KIND_FIELD];

export interface ControlsProps {
  /** The whole collection. */
  rows: readonly CollectionRow[];
  config: ReportConfig;
  /** Then a switch below says whether cards, products or both are shown. */
  hasProducts: boolean;
  arrangement: Arrangement;
  search: RefObject<HTMLInputElement | null>;
  onSearch: (text: string) => void;
  onFilters: (filters: Filter[]) => void;
  onOpenFilter: (field: FieldId | null) => void;
  onOpenArrangement: () => void;
}

/** Search, filters and the way the cards are laid out. Stays in reach while the cards scroll. */
export const Controls = ({
  rows,
  config,
  hasProducts,
  arrangement: { view, groupBy, sort },
  search,
  onSearch,
  onFilters,
  onOpenFilter,
  onOpenArrangement,
}: ControlsProps) => {
  const wide = useWide();
  const fields = useReportFields();
  const { filters } = config;
  // The names of the filters do not depend on what one types.
  const filterConfig = useMemo(
    (): ReportConfig => ({ search: '', filters, groupBy: [], sort: [], columns: [] }),
    [filters],
  );
  const Icon = view === 'pictures' ? SquaresFourIcon : wide ? TableIcon : RowsIcon;
  const isSort = ({ id }: { id: FieldId }) => id === sort.field;
  const sorted = ordersFor(hasProducts).find(isSort) ?? fields.find(isSort);
  const label = DIVISIONS.find(({ id }) => id === groupBy)?.label ?? sorted?.label ?? '';
  return (
    <div className={css.controls}>
      <SearchField ref={search} value={config.search} onChange={onSearch} placeholder="In der Sammlung suchen" />
      <FilterBar
        rows={rows}
        config={filterConfig}
        onChange={(next) => onFilters(next.filters)}
        onOpen={onOpenFilter}
        quick={QUICK}
        hidden={hasProducts && kindOf(config) ? SWITCHED : undefined}
      >
        <Chip menu icon={<Icon size={16} aria-hidden />} onClick={onOpenArrangement}>
          {`Nach ${label}`}
        </Chip>
      </FilterBar>
    </div>
  );
};
