import { CaretDownIcon } from '@phosphor-icons/react/CaretDown';
import { useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { EntryFields } from '#shared/api.ts';
import type { VariantInfo } from '#shared/card.ts';
import { CONDITION_NAMES, CONDITIONS, type Condition, GRADERS } from '#shared/conditions.ts';
import { dayOf } from '#shared/days.ts';
import { PRICE_FLAGS } from '#shared/valuation.ts';
import { useCollection } from '../../app/queries.ts';
import { Choice, Choices } from '../../ui/Choice.tsx';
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
import { GRADED_NOTE } from '../../ui/Price.tsx';
import { WorthOf } from '../collection/Worth.tsx';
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

type Variant = Pick<VariantInfo, 'key' | 'label' | 'stamp' | 'tell' | 'price'>;

interface VariantChoiceProps {
  variants: readonly Variant[];
  value: string;
  onChange: (key: string) => void;
  /** Leaves out that all of them share one price when that is said elsewhere. */
  withoutNote?: boolean;
}

/** The versions of a card with how to tell them apart and what each is worth. */
export const VariantChoice = ({ variants, value, onChange, withoutNote }: VariantChoiceProps) => {
  const name = useId();
  const isShared = variants.every(({ price }) => price.flags.includes('shared'));
  return (
    <Choices label="Variante">
      {variants.map((variant) => (
        <Choice
          key={variant.key}
          name={name}
          title={variantTitle(variant)}
          detail={variant.tell}
          value={<WorthOf price={variant.price} />}
          checked={variant.key === value}
          onChange={() => onChange(variant.key)}
        />
      ))}
      {isShared && !withoutNote && (
        <p className={css.note}>
          <strong>{PRICE_FLAGS.shared.label}.</strong> {PRICE_FLAGS.shared.text}
        </p>
      )}
    </Choices>
  );
};

/** Places the owner has used so far, most common first. */
export const usePlaces = (): string[] => {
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
  /** Leaves out the own price when it is asked for elsewhere. */
  withoutOwnPrice?: boolean;
}

/** Everything one can say about a copy: variant, condition and quantity at once, the rest on demand. */
export const EntryForm = ({ variants, value, onChange, onValid, withoutQuantity, withoutOwnPrice }: EntryFormProps) => {
  const [isOpen, setOpen] = useState(() => hasDetails(value));
  const [wrong, setWrong] = useState<readonly string[]>([]);
  const places = usePlaces();
  const more = useId();
  const details = useRef<HTMLDivElement>(null);
  const report = (field: string) => (isValid: boolean) => {
    const next = isValid ? wrong.filter((name) => name !== field) : [...new Set([...wrong, field])];
    setWrong(next);
    onValid?.(next.length === 0);
  };
  const text = (field: 'grade' | 'location' | 'note' | 'grader') => (typed: string) =>
    onChange({ [field]: typed === '' ? null : typed });
  const graders = [...new Set([...GRADERS, ...(value.grader ? [value.grader] : [])])];
  const market = variants.find(({ key }) => key === value.variantKey)?.price.value ?? null;
  // Once said it stays, or the own price would move away under the finger that types it.
  const [isSaid, setSaid] = useState(false);
  if (value.grader && value.ownPrice === null && market !== null && !isSaid) setSaid(true);
  const toggle = () => {
    // What keeps the form from being saved stays in sight.
    flushSync(() => setOpen(!isOpen || wrong.length > 0));
    // Nearest: not at all when they fit already, and never so far that the link above them is gone.
    const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    details.current!.scrollIntoView({ block: 'nearest', behavior: isCalm ? 'auto' : 'smooth' });
  };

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
      <div ref={details} className={css.details}>
        <button type="button" className={css.more} aria-expanded={isOpen} aria-controls={more} onClick={toggle}>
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
              <Field label="Gegradet von" note={value.grader && isSaid && GRADED_NOTE}>
                <Select
                  value={value.grader ?? ''}
                  onChange={(grader) => onChange(grader === '' ? { grader: null, grade: null } : { grader })}
                  options={[
                    { value: '', label: 'nicht gegradet' },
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
              {!withoutOwnPrice && (
                <Field label="Eigener Preis" note="Für ein Stück. Zählt statt des Marktpreises.">
                  <MoneyField
                    withoutZero
                    value={value.ownPrice}
                    onChange={(ownPrice) => onChange({ ownPrice })}
                    onValid={report('ownPrice')}
                  />
                </Field>
              )}
              <Field label="Notiz" stacked>
                <TextArea value={value.note ?? ''} onChange={text('note')} maxLength={2000} />
              </Field>
            </Fields>
          </div>
        )}
      </div>
    </div>
  );
};
