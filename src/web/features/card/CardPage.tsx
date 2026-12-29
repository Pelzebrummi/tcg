import type { ReactNode } from 'react';
import css from './CardPage.module.css';

export interface CardPageProps {
  /** Stays in view on the desktop while the rest scrolls. */
  picture: ReactNode;
  /** The main button and what belongs to it. On the phone always in reach of the thumb. */
  actions: ReactNode;
  children: ReactNode;
}

/** Layout of the two pages about a card: the picture first, everything about it on index cards below or beside it. */
export const CardPage = ({ picture, actions, children }: CardPageProps) => (
  <div className={css.page}>
    <div className={css.stage}>
      {picture}
      <div className={css.actions}>{actions}</div>
    </div>
    <div className={css.details}>{children}</div>
  </div>
);
