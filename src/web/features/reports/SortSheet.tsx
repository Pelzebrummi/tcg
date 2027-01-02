import type { CollectionRow } from '#shared/card.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { isList, isNumeric, type ReportField } from '#shared/report/field.ts';
import { useGames } from '../../app/queries.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, Select } from '../../ui/fields.tsx';
import { Sheet, type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import { fieldSections, useReportFields } from '../filter/filters.ts';
import { usualDirection } from './view.ts';

/** Names of both directions. */
const directionsOf = (field: ReportField): { desc: string; asc: string } => {
  if (isNumeric(field)) return { desc: 'Größte zuerst', asc: 'Kleinste zuerst' };
  if (field.kind === 'day') return { desc: 'Neueste zuerst', asc: 'Älteste zuerst' };
  // Conditions and rarities have an order of their own, which has nothing to do with the alphabet.
  if (isList(field) && field.order) return { desc: 'Absteigend', asc: 'Aufsteigend' };
  return { desc: 'Z bis A', asc: 'A bis Z' };
};

export interface SortSheetProps {
  sheet: SheetControl<undefined>;
  /** The whole collection. */
  rows: readonly CollectionRow[];
  config: ReportConfig;
  onChange: (config: ReportConfig) => void;
}

const SortPage = ({ sheet, rows, config, onChange }: SortSheetProps) => {
  const fields = useReportFields();
  const gameNames = Object.fromEntries(useGames().map(({ id, name }) => [id, name]));
  const keys = config.sort.filter((key) => fields.some(({ id, can }) => id === key.field && can.sort));
  const [first, second] = keys;
  const firstField = fields.find(({ id }) => id === first?.field);
  const chosen = keys.map(({ field }) => field);
  const options = fieldSections(fields, 'sort', rows, gameNames, chosen).flatMap(({ title, fields: offered }) =>
    offered.map(({ id, label }) => ({ value: id, label, group: title })),
  );
  const none = { value: '', label: 'Nichts' };

  const set = (sort: ReportConfig['sort']) => onChange({ ...config, sort });
  const keyFor = (id: string): ReportConfig['sort'][number] => ({
    field: id,
    dir: usualDirection(fields.find((field) => field.id === id)!),
  });
  return (
    <>
      <Fields>
        <Field label="Sortieren nach">
          <Select
            value={first?.field ?? ''}
            options={first ? options : [none, ...options]}
            onChange={(id) => set([keyFor(id), ...keys.slice(1).filter(({ field }) => field !== id)])}
          />
        </Field>
        {first && firstField && (
          <>
            <Field label="Reihenfolge">
              <Select
                value={first.dir}
                options={[
                  { value: 'desc', label: directionsOf(firstField).desc },
                  { value: 'asc', label: directionsOf(firstField).asc },
                ]}
                onChange={(dir) => set([{ ...first, dir }, ...keys.slice(1)])}
              />
            </Field>
            <Field label="Danach" note="Entscheidet, wenn zwei Einträge gleich sind.">
              <Select
                value={second?.field ?? ''}
                options={[none, ...options.filter(({ value }) => value !== first.field)]}
                onChange={(id) => set(id === '' ? [first] : [first, keyFor(id)])}
              />
            </Field>
          </>
        )}
      </Fields>
      <SheetFooter>
        <Button kind="primary" wide onClick={sheet.close}>
          Fertig
        </Button>
      </SheetFooter>
    </>
  );
};

/** Chooses the order of cards and groups. */
export const SortSheet = (props: SortSheetProps) => (
  <Sheet sheet={props.sheet} title="Sortieren" shape="dialog">
    {() => <SortPage {...props} />}
  </Sheet>
);
