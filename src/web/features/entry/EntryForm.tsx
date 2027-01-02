import { CaretDownIcon } from '@phosphor-icons/react/CaretDown';
import { useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { EntryFields } from '#shared/api.ts';
import type { VariantInfo } from '#shared/card.ts';
import { type CardCondition, CONDITION_NAMES, CONDITIONS, type Condition, GRADERS } from '#shared/conditions.ts';
import { dayOf } from '#shared/days.ts';
import type { ProductType } from '#shared/products.ts';
import { hasMarketPrice, PRICE_FLAGS } from '#shared/valuation.ts';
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
import { bringIntoView } from '../../ui/intoView.ts';
import { GRADED_NOTE } from '../../ui/Price.tsx';
import { WorthOf } from '../collection/Worth.tsx';
import { variantTitle } from './draft.ts';
import css from './EntryForm.module.css';
import { ProductConditions } from './ProductConditions.tsx';

const CONDITION_HINTS: Record<CardCondition, string> = {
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

/** Nothing else gives an opened product a value, so its own price is not among the details. */
const needsOwnPrice = ({ condition }: Pick<EntryFields, 'condition'>) => !hasMarketPrice(condition);

const hasDetails = (value: EntryFields) =>
  [value.grader, value.grade, value.location, value.note, value.paid, value.paidOn].some((entry) => entry !== null) ||
  (value.ownPrice !== null && !needsOwnPrice(value));

export interface EntryFormProps {
  /** Kind of the product it is about. Null for a card. */
  product: ProductType | null;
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
export const EntryForm = ({
  product,
  variants,
  value,
  onChange,
  onValid,
  withoutQuantity,
  withoutOwnPrice,
}: EntryFormProps) => {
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
  const isOwnPriceFirst = needsOwnPrice(value) && !withoutOwnPrice;
  const changeCondition = (condition: Condition) => {
    // The field for the price goes elsewhere then, and starts again with the last amount that was one.
    if (needsOwnPrice({ condition }) !== needsOwnPrice(value)) {
      report('ownPrice')(true);
      // It still counts, so it must not disappear among the details.
      if (value.ownPrice !== null && !needsOwnPrice({ condition })) setOpen(true);
    }
    onChange({ condition });
  };
  const ownPrice = !withoutOwnPrice && (
    <Field
      label="Eigener Preis"
      note={isOwnPriceFirst ? 'Für ein Stück. Nur damit zählt es mit.' : 'Für ein Stück. Zählt statt des Marktpreises.'}
    >
      <MoneyField
        withoutZero
        value={value.ownPrice}
        onChange={(ownPrice) => onChange({ ownPrice })}
        onValid={report('ownPrice')}
      />
    </Field>
  );
  const toggle = () => {
    // What keeps the form from being saved stays in sight.
    flushSync(() => setOpen(!isOpen || wrong.length > 0));
    bringIntoView(details.current!);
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
      {product && (
        <ProductConditions
          value={value.condition}
          onChange={changeCondition}
          hasMarket={market !== null}
          hasOwnPrice={value.ownPrice !== null}
        />
      )}
      {(!product || !withoutQuantity || isOwnPriceFirst) && (
        <Fields>
          {!product && (
            <Field
              label="Zustand"
              stacked
              note={`${CONDITION_NAMES[value.condition]}: ${CONDITION_HINTS[value.condition as CardCondition]}`}
            >
              <Segmented
                label="Zustand"
                value={value.condition as CardCondition}
                onChange={changeCondition}
                options={CONDITION_CODES}
              />
            </Field>
          )}
          {!withoutQuantity && (
            <Field label="Stückzahl">
              <Stepper value={value.quantity} max={9999} onChange={(quantity) => onChange({ quantity })} />
            </Field>
          )}
          {isOwnPriceFirst && ownPrice}
        </Fields>
      )}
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
              {/* Also with an own price. When that is emptied, nothing may move under the finger. */}
              {!product && (
                <Field label="Gegradet von" note={value.grader && market !== null && GRADED_NOTE}>
                  <Select
                    value={value.grader ?? ''}
                    onChange={(grader) => onChange(grader === '' ? { grader: null, grade: null } : { grader })}
                    options={[
                      { value: '', label: 'nicht gegradet' },
                      ...graders.map((name) => ({ value: name, label: name })),
                    ]}
                  />
                </Field>
              )}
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
              {!isOwnPriceFirst && ownPrice}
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
