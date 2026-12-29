import { WarningIcon } from '@phosphor-icons/react/Warning';
import { useEffect } from 'react';
import { createStore, useStore } from '../app/store.ts';
import css from './Toaster.module.css';

export interface ToastOptions {
  /** error stays longer and is read out at once. */
  kind?: 'info' | 'error';
  action?: { label: string; run: () => void };
}
interface Toast extends ToastOptions {
  id: number;
  text: string;
}

const current = createStore<Toast | null>(null);
let count = 0;

/** Says briefly what happened. A new message replaces the one before. */
export const toast = (text: string, options: ToastOptions = {}): void => current.set({ id: ++count, text, ...options });

export const dismissToast = (): void => current.set(null);

const Message = ({ id, text, kind, action }: Toast) => {
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new message starts the time again
  useEffect(() => {
    const timer = setTimeout(dismissToast, kind === 'error' || action ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <div className={css.toast}>
      {kind === 'error' && <WarningIcon size={20} weight="fill" aria-hidden />}
      <span className={css.text}>{text}</span>
      {action && (
        <button
          type="button"
          onClick={() => {
            dismissToast();
            action.run();
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
};

export const Toaster = () => {
  const message = useStore(current);
  // An open sheet hides everything behind it from screen readers, except what is marked with aria-live.
  return (
    <div className={css.place}>
      <div role="status" aria-live="polite">
        {message && message.kind !== 'error' && <Message key={message.id} {...message} />}
      </div>
      <div role="alert" aria-live="assertive">
        {message?.kind === 'error' && <Message key={message.id} {...message} />}
      </div>
    </div>
  );
};
