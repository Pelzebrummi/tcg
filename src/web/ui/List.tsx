import { CaretRightIcon } from '@phosphor-icons/react/CaretRight';
import type { ReactNode } from 'react';
import { cx } from './cx.ts';
import { Link } from './Link.tsx';
import css from './List.module.css';

export interface RowProps {
  title: ReactNode;
  /** Second line in smaller type. */
  detail?: ReactNode;
  /** Picture or icon in front. */
  leading?: ReactNode;
  /** At the right end, for example an amount. */
  value?: ReactNode;
  /** Opens a screen. */
  to?: string;
  /** Does something else, for example opens a sheet. */
  onClick?: () => void;
  /** Shows that the row opens something. On by default for `to`. */
  caret?: boolean;
  disabled?: boolean;
}

/** One line of a list on an index card. The lines between rows are the ruling of the card. */
export const Row = ({ title, detail, leading, value, to, onClick, caret = to !== undefined, disabled }: RowProps) => {
  const content = (
    <>
      {leading !== undefined && <span className={css.leading}>{leading}</span>}
      <span className={css.text}>
        <span className={css.title}>{title}</span>
        {detail !== undefined && <span className={css.detail}>{detail}</span>}
      </span>
      {value !== undefined && <span className={css.value}>{value}</span>}
      {caret && <CaretRightIcon className={css.caret} size={15} weight="bold" aria-hidden />}
    </>
  );
  const className = cx(css.row, (to || onClick) && !disabled && css.pressable);
  return (
    <li className={css.item}>
      {to !== undefined ? (
        <Link to={to} className={className}>
          {content}
        </Link>
      ) : onClick ? (
        <button type="button" className={className} onClick={onClick} disabled={disabled}>
          {content}
        </button>
      ) : (
        <div className={className}>{content}</div>
      )}
    </li>
  );
};

export const List = ({ children }: { children: ReactNode }) => <ul className={css.list}>{children}</ul>;
