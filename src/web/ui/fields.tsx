import { CaretUpDownIcon } from '@phosphor-icons/react/CaretUpDown';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass';
import { MinusIcon } from '@phosphor-icons/react/Minus';
import { PlusIcon } from '@phosphor-icons/react/Plus';
import { XIcon } from '@phosphor-icons/react/X';
import {
  createContext,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import type { Day } from '#shared/days.ts';
import { type Cents, formatPlain, parseMoney } from '#shared/money.ts';
import { isTouch, useOnLeave } from '../app/screen.ts';
import { cx } from './cx.ts';
import css from './fields.module.css';

/*
 * Forms look like filled-in index cards: every field is a ruled line with its name on the left and the entry on the
 * right. Put <Field> into <Fields>, and one of the controls below into <Field>.
 */

interface FieldInfo {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}
const FieldContext = createContext<FieldInfo | null>(null);

/** Attributes that connect a control with its label, note and error. */
const useField = () => {
  const field = useContext(FieldContext);
  return {
    id: field?.id,
    'aria-describedby': field?.describedBy,
    'aria-invalid': field?.invalid || undefined,
  };
};

/** The card around the lines of a form. `bare` leaves the card out when the lines already stand on one. */
export const Fields = ({ bare, children }: { bare?: boolean; children: ReactNode }) => (
  <div className={bare ? undefined : css.fields}>{children}</div>
);

export interface FieldProps {
  label: string;
  /** Explains the field below it. */
  note?: ReactNode;
  /** Says what is wrong and how to fix it. */
  error?: string | null;
  /** Puts the control below the label, for long text and wide controls. */
  stacked?: boolean;
  children: ReactNode;
}

export const Field = ({ label, note, error, stacked, children }: FieldProps) => {
  const id = useId();
  const hint = `${id}-hint`;
  const describedBy = note || error ? hint : undefined;
  return (
    <FieldContext value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={cx(css.field, stacked && css.stacked)}>
        <label className={css.label} htmlFor={id}>
          {label}
        </label>
        <div className={css.control}>{children}</div>
        {describedBy && (
          <p id={hint} className={cx(css.hint, error && css.error)}>
            {error || note}
          </p>
        )}
      </div>
    </FieldContext>
  );
};

/** "Fertig" on the keyboard of the phone puts it away. In a <form>, Enter sends that instead. */
const leaveOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
  const { key, nativeEvent, currentTarget: field } = event;
  // While a Japanese word is being composed, Enter only accepts it.
  if (key !== 'Enter' || nativeEvent.isComposing || field.form) return;
  field.blur();
  // With a real keyboard one goes on from here. Without the focus, the tab key of Safari would lead behind the sheet.
  if (!isTouch() && field.closest('[role=dialog]')) field.focus();
};

/** What is typed replaces all that is there. In Safari, the click that has led to the field ends the selection. */
const selectAll = ({ target }: FocusEvent<HTMLInputElement>) => {
  target.select();
  setTimeout(() => document.activeElement === target && target.select());
};

type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'onChange' | 'value' | 'type'>;

export interface TextFieldProps extends TextInputProps {
  /** Offered while typing. */
  suggestions?: readonly string[];
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'password' | 'url';
  ref?: Ref<HTMLInputElement>;
}

export const TextField = ({ value, onChange, type = 'text', suggestions, ...rest }: TextFieldProps) => {
  const list = useId();
  return (
    <>
      <input
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        onKeyDown={leaveOnEnter}
        {...useField()}
        {...rest}
        list={suggestions?.length ? list : undefined}
        type={type}
        className={css.input}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {suggestions && suggestions.length > 0 && (
        <datalist id={list}>
          {suggestions.map((text) => (
            <option key={text} value={text} />
          ))}
        </datalist>
      )}
    </>
  );
};

export interface TextAreaProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
}

export const TextArea = ({ value, onChange, ...rest }: TextAreaProps) => (
  <textarea
    {...useField()}
    {...rest}
    className={cx(css.input, css.area)}
    rows={2}
    value={value}
    onChange={(event) => onChange(event.target.value)}
  />
);

interface NumericFieldProps {
  value: number | null;
  /** Called with every valid entry and with null when the field is emptied. */
  onChange: (value: number | null) => void;
  placeholder?: string;
  /** Called with false while the text is no number, so that the form cannot be saved. */
  onValid?: (isValid: boolean) => void;
  /** Takes 0 for an empty field, for a price: a card without a value has none. */
  withoutZero?: boolean;
  /** Allows amounts below zero. The number pad of the iPhone has no minus, so this brings up the full keyboard. */
  signed?: boolean;
  /** For a field without a <Field> around it. */
  label?: string;
}

interface Notation {
  read(text: string): number | null;
  write(value: number): string;
  unit?: string;
  /** Says how a valid entry looks. */
  hint: string;
}

const NumericField = ({
  value,
  onChange,
  placeholder = '–',
  onValid,
  withoutZero,
  signed,
  label,
  notation: { read, write, unit, hint },
}: NumericFieldProps & { notation: Notation }) => {
  const parse = (typed: string): number | null => {
    const [, minus, rest] = /^\s*([-−–]?)(.*)$/s.exec(typed)!;
    const amount = minus && !signed ? null : read(rest!);
    return minus && amount !== null ? -amount : amount;
  };
  const [text, setText] = useState(value === null ? '' : write(value));
  const [shown, setShown] = useState(value);
  const [isWrong, setWrong] = useState(false);
  if (value !== shown) {
    // The value was changed from outside, for example by a button that empties the form.
    setShown(value);
    setText(value === null ? '' : write(value));
    setWrong(false);
  }
  const field = useField();
  const problem = useId();

  const change = (next: string) => {
    setText(next);
    const amount = next.trim() === '' ? null : parse(next);
    const isValid = amount !== null || next.trim() === '';
    onValid?.(isValid);
    if (!isValid) return;
    setWrong(false);
    // The text stays, because "0" may become "0,50".
    const entry = withoutZero && amount === 0 ? null : amount;
    setShown(entry);
    onChange(entry);
  };
  const leave = () => {
    const amount = parse(text);
    if (text.trim() !== '' && amount === null) setWrong(true);
    else if (amount !== null) setText(withoutZero && amount === 0 ? '' : write(amount));
  };
  return (
    <span className={css.money}>
      <input
        {...field}
        aria-label={label}
        aria-invalid={isWrong || field['aria-invalid']}
        aria-describedby={isWrong ? problem : field['aria-describedby']}
        className={css.input}
        type="text"
        inputMode={signed ? 'text' : 'decimal'}
        enterKeyHint="done"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={(event) => change(event.target.value)}
        onFocus={selectAll}
        onBlur={leave}
        onKeyDown={leaveOnEnter}
      />
      {unit && (
        <span className={css.unit} aria-hidden>
          {unit}
        </span>
      )}
      {isWrong && (
        <span id={problem} className={css.problem} role="alert">
          {hint}
        </span>
      )}
    </span>
  );
};

const MONEY: Notation = {
  read: parseMoney,
  write: formatPlain,
  unit: '€',
  hint: 'Bitte einen Betrag wie 12,50 eingeben.',
};
const NUMBER: Notation = {
  read: (text) => (/^\s*\d+([.,]\d+)?\s*$/.test(text) ? Number(text.replace(',', '.')) : null),
  write: (value) => String(value).replace('.', ','),
  hint: 'Bitte eine Zahl eingeben.',
};

export interface MoneyFieldProps extends NumericFieldProps {
  value: Cents | null;
  onChange: (value: Cents | null) => void;
}

/** Reads amounts the way people type them: 12,50 or 12.50 or 1.234,50. */
export const MoneyField = (props: MoneyFieldProps) => <NumericField {...props} notation={MONEY} />;

export const NumberField = (props: NumericFieldProps) => <NumericField {...props} notation={NUMBER} />;

export interface DateFieldProps {
  value: Day | null;
  onChange: (value: Day | null) => void;
  max?: Day;
}

/** Opens the calendar of the system. Safari shows nothing at all in an empty date field, so the text is added. */
export const DateField = ({ value, onChange, max }: DateFieldProps) => {
  /** For the browser, a year typed as "26" is the year 26. */
  const leave = () => {
    if (!value?.startsWith('00')) return;
    const day = value.replace('00', '20');
    onChange(max && day > max ? value.replace('00', '19') : day);
  };
  return (
    <span className={cx(css.date, !value && css.empty)}>
      <input
        {...useField()}
        type="date"
        className={css.input}
        max={max}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        onBlur={leave}
      />
      {!value && <span aria-hidden>Datum wählen</span>}
    </span>
  );
};

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  /** In a <Select>, options with the same group stand together under its name. */
  group?: string;
}
export interface SelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  /** For a select without a <Field> around it. */
  label?: string;
  disabled?: boolean;
}

/** Looks like the rest of the form and opens the selection menu of the system. */
export const Select = <T extends string>({ value, onChange, options, label, disabled }: SelectProps<T>) => (
  <span className={cx(css.select, disabled && css.disabled)}>
    <span className={css.chosen} aria-hidden>
      {options.find((option) => option.value === value)?.label ?? '–'}
    </span>
    <CaretUpDownIcon size={15} weight="bold" aria-hidden />
    <select
      {...useField()}
      aria-label={label}
      disabled={disabled}
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
    >
      {[...Map.groupBy(options, ({ group }) => group)].map(([group, members]) => {
        const lines = members.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ));
        return group === undefined ? (
          lines
        ) : (
          <optgroup key={group} label={group}>
            {lines}
          </optgroup>
        );
      })}
    </select>
  </span>
);

export interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  /** What is chosen here, for screen readers. */
  label: string;
}

/** Two to four short alternatives, all visible. */
export const Segmented = <T extends string>({ value, onChange, options, label }: SegmentedProps<T>) => {
  const name = useId();
  return (
    <fieldset className={css.segmented}>
      <legend className="visually-hidden">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className={css.segment}>
          <input
            type="radio"
            name={name}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="visually-hidden"
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
};

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

/** On iOS this is the switch of the system, which also ticks under the finger. */
export const Switch = ({ checked, onChange, label, disabled }: SwitchProps) => (
  <input
    {...useField()}
    // Unknown to React's types: turns the checkbox into the system switch in Safari.
    {...{ switch: '' }}
    type="checkbox"
    role="switch"
    aria-checked={checked}
    className={css.switch}
    aria-label={label}
    checked={checked}
    disabled={disabled}
    onChange={(event) => onChange(event.target.checked)}
  />
);

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** What is counted, for screen readers. */
  label?: string;
}

/** Minus and plus with the number in between. Holding a button repeats, tapping the number lets one type it. */
export const Stepper = ({ value, onChange, min = 1, max = 999, label = 'Stückzahl' }: StepperProps) => {
  const [typed, setTyped] = useState<string | null>(null);
  const field = useField();
  const latest = useRef({ value, onChange, typed });
  const repeat = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hasRepeated = useRef(false);
  useEffect(() => {
    latest.current = { value, onChange, typed };
  });
  useEffect(() => () => clearTimeout(repeat.current), []);

  const type = (text: string | null) => {
    latest.current.typed = text;
    setTyped(text);
  };
  /** Returns false when it is the number already, as at the limit. */
  const take = (number: number): boolean => {
    type(null);
    const next = Math.min(max, Math.max(min, number));
    if (next === latest.current.value) return false;
    latest.current.value = next;
    latest.current.onChange(next);
    return true;
  };
  /** Counts from the number in the field, also while it is being typed. */
  const step = (by: number): boolean => take(Number(latest.current.typed || latest.current.value) + by);
  const stop = () => clearTimeout(repeat.current);
  const start = (by: number) => {
    const again = (delay: number) => {
      repeat.current = setTimeout(() => {
        hasRepeated.current = true;
        if (step(by)) again(90);
      }, delay);
    };
    stop();
    hasRepeated.current = false;
    again(420);
  };
  const button = (by: number, text: string, icon: ReactNode) => (
    <button
      type="button"
      className={css.step}
      aria-label={text}
      disabled={by < 0 ? value <= min : value >= max}
      onClick={({ detail }) => {
        // Letting go after holding is a click, too, but not one more. With the keyboard, detail is 0.
        if (detail === 0 || !hasRepeated.current) step(by);
      }}
      onPointerDown={() => start(by)}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
    >
      {icon}
    </button>
  );
  const finish = () => {
    if (latest.current.typed) take(Number(latest.current.typed));
    else type(null);
  };
  // A field that is swiped away with its page never loses the focus.
  useOnLeave(finish);
  return (
    <span className={css.stepper}>
      {button(-1, 'Eins weniger', <MinusIcon size={18} weight="bold" aria-hidden />)}
      <input
        {...field}
        aria-label={field.id ? undefined : label}
        className={css.number}
        type="text"
        inputMode="numeric"
        enterKeyHint="done"
        autoComplete="off"
        value={typed ?? String(value)}
        onChange={(event) => type(event.target.value.replace(/\D/g, '').slice(0, 4))}
        onFocus={selectAll}
        onBlur={finish}
        onKeyDown={(event) => {
          leaveOnEnter(event);
          if (event.key === 'ArrowUp') step(1);
          else if (event.key === 'ArrowDown') step(-1);
          else if (event.key === 'Escape' && typed !== null) {
            // Gives up what was typed, but not yet the sheet around it. Beside a table the arrow keys belong to that again.
            event.stopPropagation();
            type(null);
            if (!event.currentTarget.closest('[role=dialog]')) event.currentTarget.blur();
          }
        }}
      />
      {button(1, 'Eins mehr', <PlusIcon size={18} weight="bold" aria-hidden />)}
    </span>
  );
};

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export const SearchField = ({ value, onChange, placeholder, autoFocus, ref }: SearchFieldProps) => (
  <search className={css.search}>
    <MagnifyingGlassIcon size={18} weight="bold" aria-hidden />
    <input
      ref={ref}
      type="search"
      enterKeyHint="search"
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      // biome-ignore lint/a11y/noAutofocus: only for screens whose purpose is searching
      autoFocus={autoFocus}
      aria-label={placeholder}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => isTouch() && leaveOnEnter(event)}
    />
    {value !== '' && (
      <button type="button" aria-label="Suche leeren" onClick={() => onChange('')}>
        <XIcon size={13} weight="bold" aria-hidden />
      </button>
    )}
  </search>
);
