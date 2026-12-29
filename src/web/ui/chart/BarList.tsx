import type { ReactNode } from 'react';
import { cx } from '../cx.ts';
import css from './BarList.module.css';

export interface Bar {
  id: string;
  label: ReactNode;
  /** Decides the length. */
  value: number;
  /** The value as text, for example "1.234,50 €". */
  text: string;
  /** Smaller text next to the value, for example "12 Karten". */
  detail?: string;
}

export interface BarListProps {
  /** Longest first. */
  bars: readonly Bar[];
  /** Opens what a bar stands for. */
  onSelect?: (id: string) => void;
}

/** Amounts side by side as bars from a common line. One colour, because the length says it all. */
export const BarList = ({ bars, onSelect }: BarListProps) => {
  const longest = Math.max(1, ...bars.map(({ value }) => value));
  return (
    <ul className={css.bars}>
      {bars.map(({ id, label, value, text, detail }) => {
        const content = (
          <>
            <span className={css.label}>{label}</span>
            <span className={css.text}>
              {detail && <span className={css.detail}>{detail}</span>}
              {text}
            </span>
            <span className={css.track} aria-hidden>
              <span className={css.bar} style={{ width: `${Math.max(0, value / longest) * 100}%` }} />
            </span>
          </>
        );
        return (
          <li key={id}>
            {onSelect ? (
              <button type="button" className={cx(css.row, css.pressable)} onClick={() => onSelect(id)}>
                {content}
              </button>
            ) : (
              <div className={css.row}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
