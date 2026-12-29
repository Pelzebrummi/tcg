import type { ReactNode } from 'react';
import { cx } from './cx.ts';
import css from './Paper.module.css';

export interface PaperProps {
  /** Written above the red rule. */
  title?: ReactNode;
  /** At the right end of the title line, for example a sum. */
  aside?: ReactNode;
  /** Adds the usual inner spacing. Leave it out for lists, which bring their own. */
  padded?: boolean;
  children: ReactNode;
}

/** An index card: the surface for everything one reads or fills in. The red rule separates subject and details. */
export const Paper = ({ title, aside, padded, children }: PaperProps) => (
  <section className={css.paper}>
    {title !== undefined && (
      <header className={css.head}>
        <h2>{title}</h2>
        {aside !== undefined && <div className={css.aside}>{aside}</div>}
      </header>
    )}
    <div className={cx(padded && css.padded)}>{children}</div>
  </section>
);

export interface TabbedPaperProps<T extends string> {
  /** Tabs along the upper edge, like the dividers in a card box. */
  tabs: readonly { id: T; label: string }[];
  active: T;
  onSelect: (id: T) => void;
  /** What the tabs choose, for screen readers. */
  label: string;
  children: ReactNode;
}

/** An index card whose upper edge carries tabs. The active tab is part of the card. */
export const TabbedPaper = <T extends string>({ tabs, active, onSelect, label, children }: TabbedPaperProps<T>) => (
  <section className={css.tabbed}>
    <fieldset className={css.tabs}>
      <legend className="visually-hidden">{label}</legend>
      {tabs.map(({ id, label: text }) => (
        <button key={id} type="button" className={css.tab} aria-pressed={id === active} onClick={() => onSelect(id)}>
          {text}
        </button>
      ))}
    </fieldset>
    <div className={cx(css.paper, css.below)}>{children}</div>
  </section>
);
