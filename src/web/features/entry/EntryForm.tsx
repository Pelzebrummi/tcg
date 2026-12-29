import { CaretDownIcon } from '@phosphor-icons/react/CaretDown';
import { CheckIcon } from '@phosphor-icons/react/Check';
import { useId, useMemo, useState } from 'react';
import type { EntryFields } from '#shared/api.ts';
import type { PriceInfo, VariantInfo } from '#shared/card.ts';
import { CONDITION_NAMES, CONDITIONS, type Condition, GRADERS } from '#shared/conditions.ts';
import { dayOf } from '#shared/days.ts';
import { useCollection } from '../../app/queries.ts';
import { cx } from '../../ui/cx.ts';
import {
  DateField,
  Field,
  Fields,
  MoneyField,
  Segmented,
  Select,
  Stepper,
  TextArea,
  TextField,
} from '../../ui/fields.tsx';
import { Amount } from '../../ui/Price.tsx';
import { variantTitle } from './draft.ts';
import css from './EntryForm.module.css';

const CONDITION_HINTS: Record<Condition, string> = {
  MT: 'wie frisch aus der Packung, ohne jeden Makel',
  NM: 'fast makellos, höchstens winzige Spuren',
  EX: 'leichte Spuren an Kanten oder Oberfläche',
  GD: 'sichtbar benutzt, Kanten und Oberfläche abgerieben',
  LP: 'deutlich bespielt, viele Kratzer und weiße Kanten',
  PL: 'stark abgenutzt, aber noch spielbar',
  PO: 'beschädigt, zum Beispiel geknickt oder beschrieben',
};
const CONDITION_CODES = CONDITIONS.map((code) => ({ value: code, label: code }));

type Variant = Pick<VariantInfo, 'key' | 'label' | 'stamp' | 'tell'> & { price: Pick<PriceInfo, 'value'> };

interface VariantChoiceProps {
  variants: readonly Variant[];
  value: string;
  onChange: (key: string) => void;
}

/** The versions of a card with how to tell them apart and what each is worth. */
const VariantChoice = ({ variants, value, onChange }: VariantChoiceProps) => {
  const name = useId();
  return (
    <fieldset className={css.variants}>
      <legend className={css.caption}>Variante</legend>
      {variants.map((variant) => (
        <label key={variant.key} className={css.variant}>
          <input
            type="radio"
            className="visually-hidden"
            name={name}
            checked={variant.key === value}
            onChange={() => onChange(variant.key)}
          />
          <CheckIcon className={css.check} size={18} weight="bold" aria-hidden />
          <span className={css.about}>
            {variantTitle(variant)}
            {variant.tell && <small>{variant.tell}</small>}
          </span>
          <Amount cents={variant.price.value} />
        </label>
      ))}
    </fieldset>
  );
};

/** Places the owner has used so far, most common first. */
const usePlaces = (): string[] => {
  const { rows } = useCollection();
  return useMemo(() => {
    const uses = new Map<string, number>();
    for (const { location } of rows) if (location) uses.set(location, (uses.get(location) ?? 0) + 1);
    return [...uses].sort((a, b) => b[1] - a[1]).map(([place]) => place);
  }, [rows]);
};

const hasDetails = (value: EntryFields) =>
  [value.grader, value.grade, value.location, value.note, value.paid, value.paidOn, value.ownPrice].some(
    (entry) => entry !== null,
  );

export interface EntryFormProps {
  variants: readonly Variant[];
  value: EntryFields;
  onChange: (changes: Partial<EntryFields>) => void;
  /** Called with false while something cannot be saved as it is typed. */
  onValid?: (isValid: boolean) => void;
  /** Leaves out the number of pieces when it is asked for elsewhere. */
  withoutQuantity?: boolean;
}

/** Everything one can say about a copy: variant, condition and quantity at once, the rest on demand. */
export const EntryForm = ({ variants, value, onChange, onValid, withoutQuantity }: EntryFormProps) => {
  const [isOpen, setOpen] = useState(() => hasDetails(value));
  const [wrong, setWrong] = useState<readonly string[]>([]);
  const places = usePlaces();
  const more = useId();
  const report = (field: string) => (isValid: boolean) => {
    const next = isValid ? wrong.filter((name) => name !== field) : [...new Set([...wrong, field])];
    setWrong(next);
    onValid?.(next.length === 0);
  };
  const text = (field: 'grade' | 'location' | 'note' | 'grader') => (typed: string) =>
    onChange({ [field]: typed === '' ? null : typed });
  const graders = [...new Set([...GRADERS, ...(value.grader ? [value.grader] : [])])];

  return (
    <div className={css.form}>
      {variants.length > 1 && (
        <VariantChoice
          variants={variants}
          value={value.variantKey}
          onChange={(variantKey) => onChange({ variantKey })}
        />
      )}
      <Fields>
        <Field
          label="Zustand"
          stacked
          note={`${CONDITION_NAMES[value.condition]}: ${CONDITION_HINTS[value.condition]}`}
        >
          <Segmented
            label="Zustand"
            value={value.condition}
            onChange={(condition) => onChange({ condition })}
            options={CONDITION_CODES}
          />
        </Field>
        {!withoutQuantity && (
          <Field label="Stückzahl">
            <Stepper value={value.quantity} max={9999} onChange={(quantity) => onChange({ quantity })} />
          </Field>
        )}
      </Fields>
      <button
        type="button"
        className={css.more}
        aria-expanded={isOpen}
        aria-controls={more}
        onClick={() => setOpen(!isOpen)}
      >
        Kaufpreis, Lagerort und mehr
        <CaretDownIcon className={cx(css.caret, isOpen && css.open)} size={14} weight="bold" aria-hidden />
      </button>
      {isOpen && (
        <div id={more}>
          <Fields>
            <Field label="Bezahlt" note="Für ein Stück.">
              <MoneyField value={value.paid} onChange={(paid) => onChange({ paid })} onValid={report('paid')} />
            </Field>
            <Field label="Gekauft am">
              <DateField value={value.paidOn} max={dayOf(new Date())} onChange={(paidOn) => onChange({ paidOn })} />
            </Field>
            <Field label="Lagerort">
              <TextField
                value={value.location ?? ''}
                onChange={text('location')}
                suggestions={places}
                placeholder="Zum Beispiel Ordner 1"
                maxLength={100}
              />
            </Field>
            <Field label="Bewertet von">
              <Select
                value={value.grader ?? ''}
                onChange={(grader) => onChange(grader === '' ? { grader: null, grade: null } : { grader })}
                options={[
                  { value: '', label: 'nicht bewertet' },
                  ...graders.map((name) => ({ value: name, label: name })),
                ]}
              />
            </Field>
            {value.grader && (
              <Field label="Note">
                <TextField
                  value={value.grade ?? ''}
                  onChange={text('grade')}
                  inputMode="decimal"
                  placeholder="Zum Beispiel 9,5"
                  maxLength={20}
                />
              </Field>
            )}
            <Field label="Eigener Preis" note="Für ein Stück. Zählt statt des Marktpreises.">
              <MoneyField
                value={value.ownPrice}
                onChange={(ownPrice) => onChange({ ownPrice: ownPrice || null })}
                onValid={report('ownPrice')}
              />
            </Field>
            <Field label="Notiz" stacked>
              <TextArea value={value.note ?? ''} onChange={text('note')} maxLength={2000} />
            </Field>
          </Fields>
        </div>
      )}
    </div>
  );
};
