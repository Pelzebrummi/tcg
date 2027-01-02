import { formatCount, unitWord } from '#shared/counts.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { type ReportField, type TotalField, totalFields } from '#shared/report/field.ts';
import type { Group, ReportResult } from '#shared/report/run.ts';
import { useReportFields } from '../filter/filters.ts';
import { widthOfFigures } from './columns.ts';
import { type Column, DataTable } from './DataTable.tsx';
import { Figure } from './Figure.tsx';
import css from './GroupTable.module.css';
import { formatShare } from './words.ts';

export interface GroupTableProps {
  result: ReportResult;
  sort: ReportConfig['sort'];
  onSort: (field: ReportField, add: boolean) => void;
  onOpen: (group: Group) => void;
}

const Count = ({ children }: { children: number }) => <span className={css.count}>{formatCount(children)}</span>;

/** The groups of a report on the desktop. The bars compare their value. */
export const GroupTable = ({ result: { groups, columns, levels, totals }, sort, onSort, onOpen }: GroupTableProps) => {
  const fields = useReportFields();
  const fieldOf = (id: string) => fields.find((field) => field.id === id);
  const level = levels[0]!;
  const longest = Math.max(1, ...groups.map((group) => group.totals.value ?? 0));

  const label: Column<Group> = {
    id: 'group',
    label: level.label,
    width: [200, 2.4],
    sort: fieldOf(level.kind === 'day' ? level.base : level.id),
    cell: (group) => (
      <button type="button" className={css.open} onClick={() => onOpen(group)}>
        {group.label}
      </button>
    ),
    hint: (group) => group.label,
  };
  const share: Column<Group> = {
    id: 'share',
    label: 'Anteil am Wert',
    width: [190, 2.4],
    cell: (group) => (
      <span className={css.share}>
        <span className={css.track} aria-hidden>
          {group.totals.value !== null && (
            <span className={css.bar} style={{ width: `${(group.totals.value / longest) * 100}%` }} />
          )}
        </span>
        <span className={css.percent}>{group.shareOfParent !== null && formatShare(group.shareOfParent)}</span>
      </span>
    ),
  };
  const pieces: Column<Group> = {
    id: 'pieces',
    label: unitWord(totals),
    end: true,
    width: [74, 0.5],
    sort: fieldOf('quantity'),
    cell: (group) => <Count>{group.totals.pieces}</Count>,
    total: <Count>{totals.pieces}</Count>,
  };
  const withoutPrice: Column<Group> = {
    id: 'withoutPrice',
    label: 'Ohne Preis',
    end: true,
    width: [84, 0.5],
    cell: (group) => group.totals.withoutPrice > 0 && <Count>{group.totals.withoutPrice}</Count>,
    total: <Count>{totals.withoutPrice}</Count>,
  };
  const figures = [...totalFields(columns), fieldOf('value') as TotalField].map(
    (field): Column<Group> => ({
      id: field.id,
      label: field.label,
      end: true,
      width: [
        Math.max(
          104,
          widthOfFigures(field, [field.total(totals), ...groups.map((group) => field.total(group.totals))])[0],
        ),
        0.6,
      ],
      sort: field,
      cell: (group) => <Figure field={field} value={field.total(group.totals)} />,
      total: <Figure field={field} value={field.total(totals)} />,
    }),
  );

  return (
    <DataTable
      label={`Gruppen nach ${level.label}`}
      columns={[label, share, pieces, ...(totals.withoutPrice > 0 ? [withoutPrice] : []), ...figures]}
      rows={groups}
      keyOf={({ key }) => key}
      sort={sort}
      onSort={onSort}
      onOpen={onOpen}
    />
  );
};
