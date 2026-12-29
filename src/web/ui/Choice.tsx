import { CheckIcon } from '@phosphor-icons/react/Check';
import type { ReactNode } from 'react';
import css from './Choice.module.css';

export interface ChoiceProps {
  title: ReactNode;
  /** Second line in smaller type. */
  detail?: ReactNode;
  /** At the right end, for example an amount. */
  value?: ReactNode;
  checked: boolean;
  /** Called when the row is chosen or, with several choices, also when it is taken away. */
  onChange: (checked: boolean) => void;
  /** Name of the group when only one row can be chosen. Without it every row is ticked on its own. */
  name?: string;
}

/** A ruled line with a tick. Several of them stand in <Choices>. */
export const Choice = ({ title, detail, value, checked, onChange, name }: ChoiceProps) => (
  <label className={css.row}>
    <input
      type={name === undefined ? 'checkbox' : 'radio'}
      className="visually-hidden"
      name={name}
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
    <CheckIcon className={css.check} size={18} weight="bold" aria-hidden />
    <span className={css.text}>
      {title}
      {detail && <small>{detail}</small>}
    </span>
    {value !== undefined && <span className={css.value}>{value}</span>}
  </label>
);

/** The card around the lines, with the question they answer. */
export const Choices = ({ label, hidden, children }: { label: string; hidden?: boolean; children: ReactNode }) => (
  <fieldset className={css.choices}>
    <legend className={hidden ? 'visually-hidden' : css.caption}>{label}</legend>
    {children}
  </fieldset>
);
