import { FunnelSimpleIcon } from '@phosphor-icons/react/FunnelSimple';
import { type ReactNode, useMemo } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import type { FieldId, ReportConfig } from '#shared/report/config.ts';
import { describeReport } from '#shared/report/describe.ts';
import { isOnlyProducts } from '#shared/report/kind.ts';
import { Chip, Chips } from '../../ui/Chip.tsx';
import { useReportFields } from './filters.ts';

export interface FilterBarProps {
  /** The whole collection, not the filtered one. */
  rows: readonly CollectionRow[];
  config: ReportConfig;
  onChange: (config: ReportConfig) => void;
  /** Opens <FilterSheet>, for one field or with null for all of them. */
  onOpen: (field: FieldId | null) => void;
  /** Fields one tap away while they are not set. */
  quick?: readonly FieldId[];
  /** Fields whose filter already shows somewhere else on the screen. They get no chip and do not count. */
  hidden?: readonly FieldId[];
  /** Further chips in front, for example for the order. */
  children?: ReactNode;
}

/** A line of chips: all filters, the ones that are set with a cross to remove them, and the most common others. */
export const FilterBar = (props: FilterBarProps) => {
  const { rows, config, onChange, onOpen, quick = [], hidden, children } = props;
  const fields = useReportFields();
  const active = useMemo(
    () =>
      describeReport(config, fields, rows).filter(
        ({ part, index }) => part === 'filter' && !hidden?.includes(config.filters[index]!.field),
      ),
    [config, fields, rows, hidden],
  );
  const isSet = (id: FieldId) => active.some(({ index }) => config.filters[index]!.field === id);
  // No product has a rarity. What tells them apart at a glance is their type.
  const near = isOnlyProducts(config) ? quick.map((id) => (id === 'rarity' ? 'product' : id)) : quick;
  return (
    <Chips label="Filter">
      {children}
      <Chip icon={<FunnelSimpleIcon size={16} weight="bold" aria-hidden />} onClick={() => onOpen(null)}>
        {active.length === 0 ? 'Filter' : `Filter (${active.length})`}
      </Chip>
      {active.map(({ index, text }) => (
        <Chip
          key={`${index} ${text}`}
          active
          onClick={() => onOpen(config.filters[index]!.field)}
          onRemove={() => onChange({ ...config, filters: config.filters.filter((_, at) => at !== index) })}
          removeLabel={`${text} entfernen`}
        >
          {text.length > 42 ? `${text.slice(0, 40)} …` : text}
        </Chip>
      ))}
      {near.map((id) => {
        const field = fields.find((entry) => entry.id === id);
        return (
          field &&
          !isSet(id) && (
            <Chip key={id} menu onClick={() => onOpen(id)}>
              {field.label}
            </Chip>
          )
        );
      })}
    </Chips>
  );
};
