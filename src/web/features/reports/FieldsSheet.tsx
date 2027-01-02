import type { CollectionRow } from '#shared/card.ts';
import type { FieldId, ReportConfig } from '#shared/report/config.ts';
import { defaultConfig } from '#shared/report/defaults.ts';
import { MAX_LEVELS } from '#shared/report/run.ts';
import { useGames } from '../../app/queries.ts';
import { useWide } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { Choice, Choices } from '../../ui/Choice.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Sheet, type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import { Steady } from '../../ui/Steady.tsx';
import { toast } from '../../ui/Toaster.tsx';
import { fieldSections, useReportFields } from '../filter/filters.ts';
import { ALWAYS_SHOWN } from './CardList.tsx';
import css from './FieldsSheet.module.css';
import { OrderedFields } from './OrderedFields.tsx';

export interface FieldsRequest {
  /** group: the levels of the report. column: what is visible of every card. */
  use: 'group' | 'column';
}

export interface FieldsSheetProps {
  sheet: SheetControl<FieldsRequest>;
  /** The whole collection. */
  rows: readonly CollectionRow[];
  config: ReportConfig;
  onChange: (config: ReportConfig) => void;
}

const TEXTS = {
  group: {
    title: 'Gruppieren',
    chosen: 'Ebenen',
    none: 'Ohne Gruppen zeigt die Auswertung die einzelnen Einträge. Wähle unten, wonach sie geordnet werden.',
  },
  column: { title: 'Spalten', chosen: 'Reihenfolge', none: 'In jeder Zeile stehen Name, Sprache, Nummer und Set.' },
};

const FieldsPage = ({ sheet, rows, config, onChange }: FieldsSheetProps) => {
  const wide = useWide();
  const fields = useReportFields();
  const gameNames = Object.fromEntries(useGames().map(({ id, name }) => [id, name]));
  const use = sheet.data?.use ?? 'group';
  const part = use === 'group' ? 'groupBy' : 'columns';
  const isFixed = (id: FieldId) => use === 'column' && !wide && ALWAYS_SHOWN.includes(id);
  const chosen = config[part].flatMap((id) => fields.find((field) => field.id === id && field.can[use]) ?? []);
  const free = chosen.filter(({ id }) => !isFixed(id));
  const ids = free.map(({ id }) => id);

  const set = (next: FieldId[]) =>
    onChange({ ...config, [part]: [...chosen.map(({ id }) => id).filter(isFixed), ...next] });
  const toggle = (id: FieldId, isOn: boolean) => {
    if (!isOn) {
      if (use === 'group' || !wide || ids.length > 1) set(ids.filter((other) => other !== id));
    } else if (use === 'group' && ids.length >= MAX_LEVELS) {
      toast('Mehr als vier Ebenen gehen nicht. Nimm zuerst eine weg.');
    } else set([...ids, id]);
  };
  const reset = () =>
    set(use === 'group' ? [] : defaultConfig(wide ? 'desktop' : 'phone').columns.filter((id) => !isFixed(id)));

  return (
    <div className={css.sections}>
      <Paper title={TEXTS[use].chosen}>
        {free.length === 0 ? (
          <p className={css.none}>{TEXTS[use].none}</p>
        ) : (
          <OrderedFields
            fields={free}
            numbered={use === 'group'}
            least={use === 'column' && wide ? 1 : 0}
            onChange={set}
          />
        )}
      </Paper>
      <Steady className={css.sections}>
        {fieldSections(fields, use, rows, gameNames, ids).map(({ title, fields: offered }) => {
          const shown = offered.filter(({ id }) => !isFixed(id));
          return (
            shown.length > 0 && (
              <Choices key={title} label={title}>
                {shown.map(({ id, label }) => (
                  <Choice
                    key={id}
                    title={label}
                    value={use === 'group' && ids.includes(id) ? ids.indexOf(id) + 1 : undefined}
                    checked={ids.includes(id)}
                    onChange={(isOn) => toggle(id, isOn)}
                  />
                ))}
              </Choices>
            )
          );
        })}
      </Steady>
      <SheetFooter>
        <div className={css.foot}>
          <Button wide onClick={reset}>
            Zurücksetzen
          </Button>
          <Button kind="primary" wide onClick={sheet.close}>
            Fertig
          </Button>
        </div>
      </SheetFooter>
    </div>
  );
};

/** Chooses the levels or the columns of a report and their order. Every change takes effect at once. */
export const FieldsSheet = (props: FieldsSheetProps) => (
  <Sheet sheet={props.sheet} title={({ use }) => TEXTS[use].title} tall>
    {() => <FieldsPage {...props} />}
  </Sheet>
);
