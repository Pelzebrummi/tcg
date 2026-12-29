import type { ReactNode } from 'react';
import { cx } from '../cx.ts';
import css from './BarList.module.css';

export interface Bar {
  id: string;
  label: ReactNode;
  /** Decides the length. */
  value: number;
  /** The value as text, for example "1.234,50 €". */
  text: ReactNode;
  /** Smaller text next to the value, for example "12 Karten". */
  detail?: string;
  /** A second line in smaller type. */
  note?: ReactNode;
}

export interface BarRowProps {
  bar: Bar;
  /** The value whose bar takes the whole width. */
  longest: number;
  /** Opens what the bar stands for. */
  onSelect?: (id: string) => void;
}

/** One line of a <BarList>, for lists that are too long to be rendered as a whole. */
export const BarRow = ({ bar: { id, label, value, text, detail, note }, longest, onSelect }: BarRowProps) => {
  const content = (
    <>
      <span className={css.label}>{label}</span>
      <span className={css.text}>
        {detail && <span className={css.detail}>{detail}</span>}
        {text}
      </span>
      {note && <span className={css.note}>{note}</span>}
      <span className={css.track} aria-hidden>
        {value > 0 && <span className={css.bar} style={{ width: `${(value / longest) * 100}%` }} />}
      </span>
    </>
  );
  return (
    <li>
      {onSelect ? (
        <button type="button" className={cx(css.row, css.pressable)} onClick={() => onSelect(id)}>
          {content}
        </button>
      ) : (
        <div className={css.row}>{content}</div>
      )}
    </li>
  );
};

export interface BarListProps extends Pick<BarRowProps, 'onSelect'> {
  /** Longest first. */
  bars: readonly Bar[];
}

/** Amounts side by side as bars from a common line. One colour, because the length says it all. */
export const BarList = ({ bars, onSelect }: BarListProps) => {
  const longest = Math.max(1, ...bars.map(({ value }) => value));
  return (
    <ul className={css.bars}>
      {bars.map((bar) => (
        <BarRow key={bar.id} bar={bar} longest={longest} onSelect={onSelect} />
      ))}
    </ul>
  );
};
