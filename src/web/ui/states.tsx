import type { ReactNode } from 'react';
import { messageOf } from '../app/api.ts';
import { Button } from './Button.tsx';
import css from './states.module.css';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  /** What belongs here and how it gets here. */
  text?: string;
  /** The button that fills the emptiness. */
  action?: ReactNode;
}

/** An empty list explains what to do next. */
export const EmptyState = ({ icon, title, text, action }: EmptyStateProps) => (
  <div className={css.state}>
    {icon}
    <h2>{title}</h2>
    {text && <p>{text}</p>}
    {action}
  </div>
);

export const ErrorState = ({ error, onRetry }: { error: unknown; onRetry?: () => void }) => (
  <div className={css.state} role="alert">
    <h2>Das ließ sich nicht laden</h2>
    <p>{messageOf(error)}</p>
    {onRetry && <Button onClick={onRetry}>Erneut versuchen</Button>}
  </div>
);

/** Appears only when something takes longer than a moment, so quick answers do not flicker. */
export const Waiting = ({ text = 'Wird geladen …' }: { text?: string }) => (
  <p className={css.waiting} role="status">
    {text}
  </p>
);
