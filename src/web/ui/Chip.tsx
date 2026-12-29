import { CaretDownIcon } from '@phosphor-icons/react/CaretDown';
import { XIcon } from '@phosphor-icons/react/X';
import type { ReactNode } from 'react';
import css from './Chip.module.css';
import { cx } from './cx.ts';

export interface ChipProps {
  children: ReactNode;
  icon?: ReactNode;
  /** The filter is set or the choice is made. */
  active?: boolean;
  onClick?: () => void;
  /** Shows an x at the end that takes the filter away. */
  onRemove?: () => void;
  /** What onRemove does, for screen readers: "Filter Sprache entfernen". */
  removeLabel?: string;
  /** Shows that a tap opens a choice. */
  menu?: boolean;
}

/** A small label for filters and quick choices. Several of them go into <Chips>. */
export const Chip = ({ children, icon, active, onClick, onRemove, removeLabel, menu }: ChipProps) => (
  <span className={cx(css.chip, active && css.active)}>
    <button type="button" className={css.main} aria-pressed={menu ? undefined : active} onClick={onClick}>
      {icon}
      <span>{children}</span>
      {menu && !onRemove && <CaretDownIcon size={12} weight="bold" aria-hidden />}
    </button>
    {onRemove && (
      <button type="button" className={css.remove} aria-label={removeLabel ?? 'Entfernen'} onClick={onRemove}>
        <XIcon size={12} weight="bold" aria-hidden />
      </button>
    )}
  </span>
);

/** A line of chips that scrolls sideways on the phone and wraps on the desktop. */
export const Chips = ({ children, label }: { children: ReactNode; label: string }) => (
  <fieldset className={css.chips}>
    <legend className="visually-hidden">{label}</legend>
    {children}
  </fieldset>
);
