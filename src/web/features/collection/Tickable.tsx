import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle';
import { CircleIcon } from '@phosphor-icons/react/Circle';
import type { ReactNode } from 'react';
import type { Keys } from './rowActions.ts';
import css from './Tickable.module.css';

export const Tick = ({ isChosen }: { isChosen: boolean }) =>
  isChosen ? (
    <CheckCircleIcon className={css.tick} size={24} weight="fill" aria-hidden />
  ) : (
    <CircleIcon className={css.empty} size={24} aria-hidden />
  );

export interface TickableProps {
  isChosen: boolean;
  onToggle: (keys: Keys) => void;
  children: ReactNode;
}

/** Makes everything inside one large check box, while several cards are being chosen. */
export const Tickable = ({ isChosen, onToggle, children }: TickableProps) => (
  <label className={css.tickable}>
    <input
      type="checkbox"
      className={css.input}
      checked={isChosen}
      onChange={(event) => onToggle(event.nativeEvent as MouseEvent)}
    />
    {children}
  </label>
);
