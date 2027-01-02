import { type FormEvent, type ReactNode, useState } from 'react';
import { flushSync } from 'react-dom';
import type { BulkPatch } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import {
  type CardCondition,
  CONDITION_NAMES,
  CONDITIONS,
  GRADERS,
  PRODUCT_CONDITIONS,
  type ProductCondition,
  usualCondition,
} from '#shared/conditions.ts';
import { countKinds, piecesText } from '#shared/counts.ts';
import { dayOf } from '#shared/days.ts';
import { hasMarketPrice } from '#shared/valuation.ts';
import { type About, sendOnce } from '../../app/attempts.ts';
import { changeMany, isDeleted, toastWithUndo } from '../../app/changes.ts';
import { useSettings } from '../../app/queries.ts';
import { isTouch } from '../../app/screen.ts';
import { useReturned, useUnsaved } from '../../app/unsaved.ts';
import { Button } from '../../ui/Button.tsx';
import {
  DateField,
  Field,
  Fields,
  MoneyField,
  Segmented,
  Select,
  Stepper,
  Switch,
  TextArea,
  TextField,
} from '../../ui/fields.tsx';
import { bringIntoView } from '../../ui/intoView.ts';
import { GRADED_NOTE } from '../../ui/Price.tsx';
import { Sheet, type SheetControl, SheetFooter, useCloseSheet } from '../../ui/Sheet.tsx';
import { usePlaces } from '../entry/EntryForm.tsx';
import css from './BulkSheet.module.css';
import { inParts } from './bulk.ts';
import type { Bulk } from './selection.ts';

type Values = Required<BulkPatch['patch']>;

/** What one switch turns on. A grade means nothing without the company that gave it. */
const PARTS = {
  condition: ['condition'],
  location: ['location'],
  note: ['note'],
  grading: ['grader', 'grade'],
  paid: ['paid'],
  paidOn: ['paidOn'],
  ownPrice: ['ownPrice'],
  quantity: ['quantity'],
} as const satisfies Record<string, readonly (keyof Values)[]>;
type Part = keyof typeof PARTS;
interface Entered extends Bulk {
  stand: string;
  on: ReadonlySet<Part>;
  values: Values;
}

/** The value that all chosen entries have in common. */
const common = <K extends keyof Values>(rows: readonly CollectionRow[], field: K): Values[K] | null => {
  const value = rows[0]![field] as Values[K];
  return rows.every((row) => row[field] === value) ? value : null;
};

interface SwitchedProps {
  label: string;
  isOn: boolean;
  onSwitch: (on: boolean) => void;
  /** The fields for the new value. */
  children: ReactNode;
}

const Switched = ({ label, isOn, onSwitch, children }: SwitchedProps) => (
  <>
    <Field label={label}>
      <Switch checked={isOn} onChange={onSwitch} />
    </Field>
    {isOn && children}
  </>
);

const FIELDS = 'input:not([type=radio]), input:checked, select, textarea';

/** The line of a form around one of its fields. */
const lineOf = (field: Element, other: Element): Element => {
  let line = field;
  while (!line.parentElement!.contains(other)) line = line.parentElement!;
  return line;
};

/** Goes on to the field that a switch has just brought up, so that one can type at once. A phone keeps its keyboard away. */
const goOn = ({ target, currentTarget: form }: FormEvent<HTMLElement>) => {
  const changed = target as HTMLInputElement;
  if (!changed.matches('[role=switch]:checked')) return;
  // Only this brings up the field.
  flushSync(() => {});
  const fields = [...form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(FIELDS)];
  const next = fields[fields.indexOf(changed) + 1]!;
  if (isTouch()) {
    bringIntoView(lineOf(next, changed));
    return;
  }
  next.focus();
  // The new entry replaces the one that all cards have in common.
  if ('select' in next) next.select();
};

const BulkForm = ({ rows, onSaved }: { rows: readonly CollectionRow[]; onSaved: () => void }) => {
  const settings = useSettings();
  const places = usePlaces();
  const close = useCloseSheet();
  const again = useReturned<Entered>('bulk');
  // The cards it was opened for. Others are chosen as soon as it has to give way to a form that comes back.
  const [ids] = useState(() => again?.ids ?? rows.map(({ id }) => id));
  /** When the last of them was changed. */
  const [stand] = useState(
    () =>
      again?.stand ??
      rows
        .map(({ updatedAt }) => updatedAt)
        .sort()
        .at(-1)!,
  );
  const [on, setOn] = useState<ReadonlySet<Part>>(again?.on ?? new Set());
  const [wrong, setWrong] = useState<ReadonlySet<Part>>(new Set());
  const [values, setValues] = useState<Values>(
    () =>
      again?.values ?? {
        condition: common(rows, 'condition') ?? usualCondition(rows[0]!.product, settings),
        location: common(rows, 'location'),
        note: common(rows, 'note'),
        grader: common(rows, 'grader'),
        grade: common(rows, 'grade'),
        paid: common(rows, 'paid'),
        paidOn: common(rows, 'paidOn'),
        ownPrice: common(rows, 'ownPrice'),
        quantity: common(rows, 'quantity') ?? 1,
      },
  );
  const counts = countKinds(rows);
  const pieces = piecesText(counts);
  // Each kind has conditions of its own.
  const isMixed = counts.cards > 0 && counts.products > 0;
  const about: About = { card: `bulk/${ids}`, stand };
  const [isSaving, run] = useUnsaved('bulk', {
    entered: { ids, stand, on, values } satisfies Entered,
    isChanged: on.size > 0,
    name: pieces,
    message: 'Änderungen nicht gespeichert',
    about,
    isOver: () => ids.every(isDeleted),
  });
  const change = (changes: Partial<Values>) => setValues((now) => ({ ...now, ...changes }));
  const report = (part: Part) => (isValid: boolean) =>
    setWrong((now) => (isValid ? now.difference(new Set([part])) : now.union(new Set([part]))));
  const part = (id: Part) => ({
    isOn: on.has(id),
    onSwitch: (next: boolean) => {
      setOn((now) => (next ? now.union(new Set([id])) : now.difference(new Set([id]))));
      report(id)(true);
    },
  });

  const save = async () => {
    const fields = [...on].flatMap((id): readonly (keyof Values)[] => PARTS[id]);
    const patch: BulkPatch['patch'] = Object.fromEntries(fields.map((field) => [field, values[field]]));
    const results = await inParts(
      rows.map(({ id }) => id),
      (part) => sendOnce(about, { ids: part, patch }, changeMany),
    );
    close(onSaved);
    toastWithUndo(`${pieces} geändert`, ...results);
  };

  return (
    <div className={css.form} inert={isSaving} onChange={goOn}>
      <p className={css.hint}>
        Geändert wird nur, was du einschaltest. Ein leeres Feld löscht die Angabe.
        {isMixed && ' Den Zustand kannst du nur ändern, wenn du nur Karten oder nur Produkte auswählst.'}
      </p>
      <Fields>
        {counts.products === 0 && (
          <Switched label="Zustand" {...part('condition')}>
            <Field label="Neuer Zustand" stacked note={CONDITION_NAMES[values.condition]}>
              <Segmented
                label="Neuer Zustand"
                value={values.condition as CardCondition}
                onChange={(condition) => change({ condition })}
                options={CONDITIONS.map((code) => ({ value: code, label: code }))}
              />
            </Field>
          </Switched>
        )}
        {counts.cards === 0 && (
          <Switched label="Zustand" {...part('condition')}>
            <Field
              label="Neuer Zustand"
              note={!hasMarketPrice(values.condition) && 'Zählt nur mit einem eigenen Preis.'}
            >
              <Select
                value={values.condition as ProductCondition}
                onChange={(condition) => change({ condition })}
                options={PRODUCT_CONDITIONS.map((code) => ({ value: code, label: CONDITION_NAMES[code] }))}
              />
            </Field>
          </Switched>
        )}
        <Switched label="Lagerort" {...part('location')}>
          <Field label="Neuer Lagerort">
            <TextField
              value={values.location ?? ''}
              onChange={(location) => change({ location: location || null })}
              suggestions={places}
              placeholder="Zum Beispiel Ordner 1"
              maxLength={100}
            />
          </Field>
        </Switched>
        <Switched label="Notiz" {...part('note')}>
          <Field label="Neue Notiz" stacked>
            <TextArea value={values.note ?? ''} onChange={(note) => change({ note: note || null })} maxLength={2000} />
          </Field>
        </Switched>
        {counts.products === 0 && (
          <Switched label="Grading" {...part('grading')}>
            <Field label="Gegradet von" note={values.grader && GRADED_NOTE}>
              <Select
                value={values.grader ?? ''}
                onChange={(grader) => change(grader ? { grader } : { grader: null, grade: null })}
                options={[
                  { value: '', label: 'nicht gegradet' },
                  ...[...new Set([...GRADERS, ...(values.grader ? [values.grader] : [])])].map((name) => ({
                    value: name,
                    label: name,
                  })),
                ]}
              />
            </Field>
            {values.grader && (
              <Field label="Note">
                <TextField
                  value={values.grade ?? ''}
                  onChange={(grade) => change({ grade: grade || null })}
                  inputMode="decimal"
                  placeholder="Zum Beispiel 9,5"
                  maxLength={20}
                />
              </Field>
            )}
          </Switched>
        )}
        <Switched label="Kaufpreis" {...part('paid')}>
          <Field label="Bezahlt für ein Stück">
            <MoneyField value={values.paid} onChange={(paid) => change({ paid })} onValid={report('paid')} />
          </Field>
        </Switched>
        <Switched label="Kaufdatum" {...part('paidOn')}>
          <Field label="Gekauft am">
            <DateField value={values.paidOn} max={dayOf(new Date())} onChange={(paidOn) => change({ paidOn })} />
          </Field>
        </Switched>
        <Switched label="Eigener Preis" {...part('ownPrice')}>
          <Field label="Preis für ein Stück" note="Zählt statt des Marktpreises.">
            <MoneyField
              withoutZero
              value={values.ownPrice}
              onChange={(ownPrice) => change({ ownPrice })}
              onValid={report('ownPrice')}
            />
          </Field>
        </Switched>
        <Switched label="Stückzahl" {...part('quantity')}>
          <Field label="Je Eintrag">
            <Stepper value={values.quantity} max={9999} onChange={(quantity) => change({ quantity })} />
          </Field>
        </Switched>
      </Fields>
      <SheetFooter>
        <Button
          kind="primary"
          wide
          busy={isSaving}
          disabled={on.size === 0 || [...on].some((id) => wrong.has(id))}
          onClick={() => run(save)}
        >
          Speichern
        </Button>
      </SheetFooter>
    </div>
  );
};

export interface BulkSheetProps {
  /** const bulk = useSheet('alle-bearbeiten') */
  sheet: SheetControl<undefined>;
  /** The chosen entries. */
  rows: readonly CollectionRow[];
  /** Called when everything is saved and the form is still open. */
  onSaved: () => void;
}

/** Changes the same things on many entries at once. */
export const BulkSheet = ({ sheet, rows, onSaved }: BulkSheetProps) => (
  <Sheet sheet={sheet} title={`${piecesText(countKinds(rows))} bearbeiten`} tall>
    {() => rows.length > 0 && <BulkForm rows={rows} onSaved={onSaved} />}
  </Sheet>
);
