import type { ReactNode } from 'react';
import { cx } from '../../ui/cx.ts';
import css from './Facts.module.css';

export interface Fact {
  label: string;
  /** Without a value the line is left out. */
  value: ReactNode;
  /** Puts the value below the label, for long text. */
  stacked?: boolean;
}

/** Ruled lines with a name and what is known about it. */
export const Facts = ({ facts }: { facts: readonly Fact[] }) => (
  <dl className={css.facts}>
    {facts
      .filter(({ value }) => value)
      .map(({ label, value, stacked }) => (
        <div key={label} className={cx(css.fact, stacked && css.stacked)}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
  </dl>
);
