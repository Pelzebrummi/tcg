import { useId, useMemo, useState } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import { formatCount, shortPiecesText } from '#shared/counts.ts';
import { formatMoney } from '#shared/money.ts';
import type { Kind } from '#shared/products.ts';
import type { FieldId, Filter, ReportConfig } from '#shared/report/config.ts';
import { describeReport } from '#shared/report/describe.ts';
import { facetCounts } from '#shared/report/facets.ts';
import {
  type DayField,
  isList,
  isNumeric,
  NONE,
  type NumberField as Numeric,
  type ReportField,
} from '#shared/report/field.ts';
import { activeFilters } from '#shared/report/filter.ts';
import { kindOf } from '#shared/report/kind.ts';
import { indexValues } from '#shared/report/values.ts';
import { fold } from '#shared/text.ts';
import { useGames } from '../../app/queries.ts';
import { Button } from '../../ui/Button.tsx';
import { Chip, Chips } from '../../ui/Chip.tsx';
import { Choice, Choices } from '../../ui/Choice.tsx';
import { DateField, Field, Fields, MoneyField, NumberField, SearchField, Segmented } from '../../ui/fields.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Sheet, type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import css from './FilterSheet.module.css';
import { countPieces, fieldSections, filterOf, useReportFields, withFilter } from './filters.ts';

export interface FilterRequest {
  /** Opens the choices of one field at once. Null shows all fields. */
  field: FieldId | null;
}

export interface FilterSheetProps {
  /** const filter = useSheet<FilterRequest>('filter'); filter.open({ field: null }) */
  sheet: SheetControl<FilterRequest>;
  /** The whole collection, not the filtered one. */
  rows: readonly CollectionRow[];
  config: ReportConfig;
  onChange: (config: ReportConfig) => void;
}

interface EditorProps<T extends ReportField = ReportField> {
  field: T;
  rows: readonly CollectionRow[];
  config: ReportConfig;
  filter: Filter | undefined;
  onFilter: (filter: Filter | null) => void;
}

/** What each filter is set to, by field. */
const useTexts = (config: ReportConfig, rows: readonly CollectionRow[], fields: readonly ReportField[]) =>
  useMemo(() => {
    const texts = new Map<FieldId, string>();
    for (const { part, index, text } of describeReport(config, fields, rows)) {
      const filter = config.filters[index];
      if (part === 'filter' && filter) texts.set(filter.field, text);
    }
    return texts;
  }, [config, rows, fields]);

const AllFields = ({
  rows,
  config,
  onOpen,
}: Pick<EditorProps, 'rows' | 'config'> & { onOpen: (field: FieldId) => void }) => {
  const fields = useReportFields();
  const games = useGames();
  const texts = useTexts(config, rows, fields);
  const sections = useMemo(() => {
    const names = Object.fromEntries(games.map(({ id, name }) => [id, name]));
    return fieldSections(
      fields,
      'filter',
      rows,
      names,
      config.filters.map(({ field }) => field),
    );
  }, [fields, games, rows, config.filters]);
  return (
    <div className={css.sections}>
      {sections.map(({ title, fields: offered }) => (
        <Paper key={title} title={title}>
          <List>
            {offered.map(({ id, label }) => {
              const text = texts.get(id);
              return (
                <Row
                  key={id}
                  title={label}
                  detail={text && <span className={css.set}>{text.replace(`${label}: `, '')}</span>}
                  caret
                  onClick={() => onOpen(id)}
                />
              );
            })}
          </List>
        </Paper>
      ))}
    </div>
  );
};

/** More lines than this would take long to draw and nobody reads them. */
const MOST = 150;

const ValuesEditor = ({ field, rows, config, filter, onFilter }: EditorProps) => {
  const fields = useReportFields();
  const [search, setSearch] = useState('');
  const facet = useMemo(() => facetCounts(rows, config, fields, field.id), [rows, config, fields, field.id]);
  const values = facet?.kind === 'values' ? facet.values : [];
  // "Without a value" from a report means the same as ticking that line.
  const chosen = filter?.op === 'in' || filter?.op === 'notIn' ? filter.values : filter?.op === 'known' ? [NONE] : [];
  const op = filter?.op === 'notIn' || (filter?.op === 'known' && filter.known) ? 'notIn' : 'in';
  // Remembered while nothing is ticked yet.
  const [mode, setMode] = useState<'in' | 'notIn'>(op);
  const words = fold(search);
  const found = words ? values.filter(({ label }) => fold(label).includes(words)) : values;

  const set = (keys: string[], how = mode) =>
    onFilter(keys.length === 0 ? null : { field: field.id, op: how, values: keys });
  return (
    <div className={css.sections}>
      <Segmented
        label="Wirkung"
        value={mode}
        onChange={(next) => {
          setMode(next);
          set(chosen, next);
        }}
        options={[
          { value: 'in', label: 'Nur diese' },
          { value: 'notIn', label: 'Alle außer diesen' },
        ]}
      />
      {values.length > 12 && <SearchField value={search} onChange={setSearch} placeholder={`${field.label} suchen`} />}
      {found.length === 0 ? (
        <p className={css.nothing}>{words ? `„${search}“ kommt nicht vor.` : 'Dazu gibt es nichts.'}</p>
      ) : (
        <Choices label={field.label} hidden>
          {found.slice(0, MOST).map(({ key, label, pieces, value }) => (
            <Choice
              key={key}
              title={label}
              value={
                <span className={css.count}>
                  {formatCount(pieces)}
                  <small>{value === null ? 'kein Preis' : formatMoney(value)}</small>
                </span>
              }
              checked={chosen.includes(key)}
              onChange={(checked) => set(checked ? [...chosen, key] : chosen.filter((other) => other !== key))}
            />
          ))}
        </Choices>
      )}
      {found.length > MOST && <p className={css.nothing}>{`${found.length - MOST} weitere, bitte suchen.`}</p>}
    </div>
  );
};

/** Whether entries with, without or regardless of a value are meant. Entering a limit always means those with one. */
const Presence = ({ field, filter, onFilter }: Pick<EditorProps, 'field' | 'filter' | 'onFilter'>) => {
  const name = useId();
  const known = filter?.op === 'known' ? filter.known : null;
  const set = (value: boolean | null) =>
    onFilter(value === null ? null : { field: field.id, op: 'known', known: value });
  return (
    <Choices label="Angabe" hidden>
      <Choice name={name} title="Alle" checked={!filter} onChange={() => set(null)} />
      <Choice name={name} title={field.present} checked={known === true} onChange={() => set(true)} />
      <Choice name={name} title={field.missing} checked={known === false} onChange={() => set(false)} />
    </Choices>
  );
};

interface Preset {
  label: string;
  filter: Filter;
}

const Presets = ({ presets, filter, onFilter }: Pick<EditorProps, 'filter' | 'onFilter'> & { presets: Preset[] }) => {
  const now = JSON.stringify(filter);
  return (
    <Chips label="Vorschläge">
      {presets.map((preset) => {
        const active = JSON.stringify(preset.filter) === now;
        return (
          <Chip key={preset.label} active={active} onClick={() => onFilter(active ? null : preset.filter)}>
            {preset.label}
          </Chip>
        );
      })}
    </Chips>
  );
};

/** Figures that can fall below zero. They have no bands, but a clear question. */
const DIRECTIONS: Record<string, [up: string, down: string]> = {
  gain: ['Im Gewinn', 'Im Verlust'],
  gainPercent: ['Im Gewinn', 'Im Verlust'],
  change7: ['Gestiegen', 'Gefallen'],
  change30: ['Gestiegen', 'Gefallen'],
};

const RangeEditor = ({ field, rows, config, filter, onFilter }: EditorProps<Numeric>) => {
  const fields = useReportFields();
  const facet = useMemo(() => facetCounts(rows, config, fields, field.id), [rows, config, fields, field.id]);
  const direction = DIRECTIONS[field.id];
  const presets = useMemo((): Preset[] => {
    if (direction) {
      const step = field.kind === 'money' ? 1 : 0.1;
      return [
        { label: direction[0], filter: { field: field.id, op: 'range', min: step, max: null } },
        { label: direction[1], filter: { field: field.id, op: 'range', min: null, max: -step } },
      ];
    }
    const { values } = indexValues(rows, field);
    return field.kind === 'money' && values.length > 1 ? values.filter(({ key }) => key !== NONE) : [];
  }, [direction, rows, field]);
  const range = filter?.op === 'range' ? filter : { min: null, max: null };
  const set = (limits: { min?: number | null; max?: number | null }) => {
    const next = { field: field.id, op: 'range' as const, min: range.min, max: range.max, ...limits };
    onFilter(next.min === null && next.max === null ? null : next);
  };
  const limit = (value: number | null | undefined) =>
    value === null || value === undefined ? undefined : field.format(value).replace(/\s*€$/, '');
  const Input = field.kind === 'money' ? MoneyField : NumberField;
  const extremes = facet?.kind === 'range' ? facet : null;
  return (
    <div className={css.sections}>
      {presets.length > 0 && <Presets presets={presets} filter={filter} onFilter={onFilter} />}
      <Fields>
        <Field label="Ab">
          <Input
            signed={direction !== undefined}
            value={range.min}
            onChange={(min) => set({ min })}
            placeholder={limit(extremes?.min)}
          />
        </Field>
        <Field label="Bis">
          <Input
            signed={direction !== undefined}
            value={range.max}
            onChange={(max) => set({ max })}
            placeholder={limit(extremes?.max)}
          />
        </Field>
      </Fields>
      <Presence field={field} filter={filter} onFilter={onFilter} />
    </div>
  );
};

const DaysEditor = ({ field, rows, filter, onFilter }: EditorProps<DayField>) => {
  const presets = useMemo((): Preset[] => {
    const last = (days: number): Preset => ({
      label: `Letzte ${days} Tage`,
      filter: { field: field.id, op: 'last', days },
    });
    const years = new Set(rows.flatMap((row) => field.read(row)?.slice(0, 4) ?? []));
    return [
      ...(field.id === 'released' ? [] : [last(7), last(30)]),
      ...[...years]
        .sort()
        .reverse()
        .slice(0, 12)
        .map(
          (year): Preset => ({
            label: year,
            filter: { field: field.id, op: 'days', from: `${year}-01-01`, to: `${year}-12-31` },
          }),
        ),
    ];
  }, [field, rows]);
  const range = filter?.op === 'days' ? filter : { from: null, to: null };
  const set = (limits: { from?: string | null; to?: string | null }) => {
    const next = { field: field.id, op: 'days' as const, from: range.from, to: range.to, ...limits };
    onFilter(next.from === null && next.to === null ? null : next);
  };
  return (
    <div className={css.sections}>
      <Presets presets={presets} filter={filter} onFilter={onFilter} />
      <Fields>
        <Field label="Von">
          <DateField value={range.from} onChange={(from) => set({ from })} />
        </Field>
        <Field label="Bis">
          <DateField value={range.to} onChange={(to) => set({ to })} />
        </Field>
      </Fields>
      <Presence field={field} filter={filter} onFilter={onFilter} />
    </div>
  );
};

const Editor = (props: EditorProps) => {
  const { field } = props;
  if (isNumeric(field)) return <RangeEditor {...props} field={field} />;
  if (isList(field)) return <ValuesEditor {...props} />;
  return <DaysEditor {...props} field={field} />;
};

/** What the button says when nothing is left to show. */
const NOTHING: Record<Kind | 'both', string> = {
  card: 'Keine Karten',
  product: 'Keine Produkte',
  both: 'Keine Treffer',
};

const FilterPage = ({ sheet, rows, config, onChange, id }: FilterSheetProps & { id: FieldId | null }) => {
  const fields = useReportFields();
  const field = fields.find((entry) => entry.id === id);
  const found = useMemo(() => countPieces(rows, config, fields), [rows, config, fields]);
  const kind = rows.some(({ product }) => product) ? (kindOf(config) ?? 'both') : 'card';
  const isSet = field ? filterOf(config, field.id) !== undefined : activeFilters(config, fields).length > 0;
  return (
    <>
      {field ? (
        <Editor
          key={field.id}
          field={field}
          rows={rows}
          config={config}
          filter={filterOf(config, field.id)}
          onFilter={(filter) => onChange(withFilter(config, field.id, filter))}
        />
      ) : (
        <AllFields rows={rows} config={config} onOpen={(next) => sheet.open({ field: next })} />
      )}
      <SheetFooter>
        <div className={css.foot}>
          <Button
            wide
            disabled={!isSet}
            onClick={() => onChange(field ? withFilter(config, field.id, null) : { ...config, filters: [] })}
          >
            Zurücksetzen
          </Button>
          <Button kind="primary" wide onClick={sheet.close}>
            {found.cards + found.products === 0 ? NOTHING[kind] : `${shortPiecesText(found)} zeigen`}
          </Button>
        </div>
      </SheetFooter>
    </>
  );
};

/** Sets the filters of the collection or a report. Every change takes effect at once, the button only closes. */
export const FilterSheet = (props: FilterSheetProps) => {
  const fields = useReportFields();
  return (
    <Sheet
      sheet={props.sheet}
      title={(request) => fields.find(({ id }) => id === request?.field)?.label ?? 'Filter'}
      tall
    >
      {(request) => <FilterPage {...props} id={request?.field ?? null} />}
    </Sheet>
  );
};
