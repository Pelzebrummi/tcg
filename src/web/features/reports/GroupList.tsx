import { formatCount, shortPiecesText } from '#shared/counts.ts';
import { formatMoney } from '#shared/money.ts';
import { totalFields } from '#shared/report/field.ts';
import type { Group, ReportResult } from '#shared/report/run.ts';
import { BarRow } from '../../ui/chart/BarList.tsx';

import { Figure } from './Figure.tsx';
import css from './GroupList.module.css';
import { useWindowRows } from './windowRows.ts';
import { formatShare } from './words.ts';

export interface GroupListProps {
  result: ReportResult;
  onOpen: (group: Group) => void;
}

/** The groups of a report on the phone, as bars with everything there is to know about them. */
export const GroupList = ({ result: { groups, columns }, onOpen }: GroupListProps) => {
  const figures = totalFields(columns);
  const longest = Math.max(1, ...groups.map(({ totals }) => totals.value ?? 0));
  const { box, visible, style } = useWindowRows<HTMLUListElement>({
    name: 'groups',
    count: groups.length,
    size: 74,
    keyOf: (index) => groups[index]!.key,
  });
  return (
    <ul ref={box} style={style}>
      {visible.map((index) => {
        const group = groups[index]!;
        const { totals, shareOfParent } = group;
        return (
          <BarRow
            key={group.key}
            longest={longest}
            onSelect={() => onOpen(group)}
            bar={{
              id: group.key,
              label: <span className={css.name}>{group.label}</span>,
              value: totals.value ?? 0,
              text: totals.value === null ? <span className={css.none}>kein Preis</span> : formatMoney(totals.value),
              note: (
                <span className={css.note}>
                  <span>
                    {shortPiecesText(totals)}
                    {totals.value !== null &&
                      totals.withoutPrice > 0 &&
                      `, ${formatCount(totals.withoutPrice)} ohne Preis`}
                  </span>
                  <span>{shareOfParent !== null && formatShare(shareOfParent)}</span>
                  {figures.map((field) => (
                    <span key={field.id} className={css.figure}>
                      {field.label} <Figure field={field} value={field.total(totals)} />
                    </span>
                  ))}
                </span>
              ),
            }}
          />
        );
      })}
    </ul>
  );
};
