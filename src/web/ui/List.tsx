import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut';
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
  /** Opens a page of somebody else, outside of the app. */
  href?: string;
  /** Does something else, for example opens a sheet. With `to`, it comes before the screen opens. */
  onClick?: () => void;
  /** Shows that the row opens something. On by default for `to`. */
  caret?: boolean;
  disabled?: boolean;
  /** An <IconButton> at the end of the line for something else than the row itself does. */
  action?: ReactNode;
  /** div: inside an <li> of the caller, for example within a <SwipeRow>. */
  as?: 'li' | 'div';
}

/** One line of a list on an index card. The lines between rows are the ruling of the card. */
export const Row = ({
  title,
  detail,
  leading,
  value,
  to,
  href,
  onClick,
  caret = to !== undefined,
  disabled,
  action,
  as: Item = 'li',
}: RowProps) => {
  const content = (
    <>
      {leading !== undefined && <span className={css.leading}>{leading}</span>}
      <span className={css.text}>
        <span className={css.title}>{title}</span>
        {detail !== undefined && <span className={css.detail}>{detail}</span>}
      </span>
      {value !== undefined && <span className={css.value}>{value}</span>}
      {caret && <CaretRightIcon className={css.caret} size={15} weight="bold" aria-hidden />}
      {href !== undefined && <ArrowSquareOutIcon className={css.caret} size={17} aria-hidden />}
    </>
  );
  const className = cx(css.row, (to || href || onClick) && !disabled && css.pressable);
  return (
    <Item className={cx(css.item, action !== undefined && css.withAction)}>
      {to !== undefined ? (
        <Link to={to} className={className} onClick={onClick}>
          {content}
        </Link>
      ) : href !== undefined ? (
        <a href={href} target="_blank" rel="noreferrer" className={className}>
          {content}
        </a>
      ) : onClick ? (
        <button type="button" className={className} onClick={onClick} disabled={disabled}>
          {content}
        </button>
      ) : (
        <div className={className}>{content}</div>
      )}
      {action}
    </Item>
  );
};

export const List = ({ children }: { children: ReactNode }) => <ul className={css.list}>{children}</ul>;
