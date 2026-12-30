import type { CollectionRow } from '#shared/card.ts';
import type { FieldId } from '#shared/report/config.ts';
import { useGames } from '../../app/queries.ts';
import { Button } from '../../ui/Button.tsx';
import { Choice, Choices } from '../../ui/Choice.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { SheetFooter } from '../../ui/Sheet.tsx';
import { Steady } from '../../ui/Steady.tsx';
import { fieldSections, useReportFields } from '../filter/filters.ts';
import { OrderedFields } from '../reports/OrderedFields.tsx';
import css from './ArrangeSheet.module.css';
import { USUAL_COLUMNS } from './arrange.ts';

export interface ColumnsPageProps {
  rows: readonly CollectionRow[];
  columns: readonly FieldId[];
  onChange: (columns: readonly FieldId[]) => void;
}

/** Which columns the table has and in which order. The name always comes first. */
export const ColumnsPage = ({ rows, columns, onChange }: ColumnsPageProps) => {
  const fields = useReportFields();
  const gameNames = Object.fromEntries(useGames().map(({ id, name }) => [id, name]));
  const chosen = columns.flatMap((id) => fields.find((field) => field.id === id) ?? []);
  return (
    <div className={css.page}>
      {chosen.length > 0 && (
        <Paper title="Reihenfolge">
          <OrderedFields fields={chosen} least={0} onChange={onChange} />
        </Paper>
      )}
      <Steady className={css.page}>
        {fieldSections(fields, 'column', rows, gameNames, columns).map(({ title, fields: offered }) => (
          <Choices key={title} label={title}>
            {offered.map(
              ({ id, label }) =>
                id !== 'name' && (
                  <Choice
                    key={id}
                    title={label}
                    checked={columns.includes(id)}
                    onChange={(isOn) => onChange(isOn ? [...columns, id] : columns.filter((other) => other !== id))}
                  />
                ),
            )}
          </Choices>
        ))}
      </Steady>
      <SheetFooter>
        <Button wide onClick={() => onChange(USUAL_COLUMNS)}>
          Übliche Spalten
        </Button>
      </SheetFooter>
    </div>
  );
};
