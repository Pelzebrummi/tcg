import type { ButtonHTMLAttributes, ReactNode } from 'react';
import css from './Button.module.css';
import { cx } from './cx.ts';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  /** primary: the one thing to do here. secondary: other actions. plain: text only. danger: deletes something. */
  kind?: 'primary' | 'secondary' | 'plain' | 'danger';
  /** Takes the whole width and is taller, for the main action of a sheet or form. */
  wide?: boolean;
  icon?: ReactNode;
  /** The action is running. Prevents a second tap. */
  busy?: boolean;
  children: ReactNode;
}

export const Button = ({ kind = 'secondary', wide, icon, busy, disabled, children, ...rest }: ButtonProps) => (
  <button
    type="button"
    {...rest}
    className={cx(css.button, css[kind], wide && css.wide)}
    disabled={disabled || busy}
    aria-busy={busy || undefined}
  >
    {icon}
    <span className={css.label}>{children}</span>
  </button>
);

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> {
  /** What the button does. Read out, and shown as a tooltip on the desktop. */
  label: string;
  icon: ReactNode;
  /** filled: on a round background, for example to close a sheet. */
  filled?: boolean;
}

export const IconButton = ({ label, icon, filled, ...rest }: IconButtonProps) => (
  <button type="button" {...rest} className={cx(css.iconButton, filled && css.filled)} aria-label={label} title={label}>
    {icon}
  </button>
);
