import { WarningIcon } from '@phosphor-icons/react/Warning';
import { useEffect, useEffectEvent, useState } from 'react';
import { useWide } from '../app/screen.ts';
import { createStore, useStore } from '../app/store.ts';
import css from './Toaster.module.css';

export interface ToastOptions {
  /** error stays longer and is read out at once. With an action, a second try, it stays for a minute. */
  kind?: 'info' | 'error';
  /** With the label "Rückgängig", Ctrl+Z does the same. */
  action?: { label: string; run: () => void };
  /** Stays for a minute, too. Not on the phone, where a message lies on top of the list. */
  stays?: boolean;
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

/** In a text field the same keys take back what was typed there. */
const isUndo = ({ key, ctrlKey, metaKey, shiftKey, altKey, target }: KeyboardEvent): boolean =>
  (ctrlKey || metaKey) &&
  !shiftKey &&
  !altKey &&
  key.toLowerCase() === 'z' &&
  !(target instanceof Element && target.matches('input:not([type=checkbox], [type=radio]), textarea'));

const useUndoKeys = (isOn: boolean, undo: () => void): void => {
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (!isUndo(event)) return;
    // Otherwise the browser takes back what was typed last as well.
    event.preventDefault();
    undo();
  });
  useEffect(() => {
    if (!isOn) return;
    const listen = (event: KeyboardEvent) => press(event);
    addEventListener('keydown', listen);
    return () => removeEventListener('keydown', listen);
  }, [isOn]);
};

const Message = ({ text, kind, action, stays }: Toast) => {
  const isError = kind === 'error';
  const wide = useWide();
  const [hasPointer, setHasPointer] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const isHeld = hasPointer || hasFocus;
  // Before a second try, the person may first have to look after the connection.
  const isLong = (isError && action) || (stays && wide);
  const time = isLong ? 60_000 : isError || action ? 7000 : 3500;
  useEffect(() => {
    if (isHeld) return;
    const timer = setTimeout(dismissToast, time);
    return () => clearTimeout(timer);
  }, [isHeld, time]);

  const act = () => {
    dismissToast();
    action?.run();
  };
  useUndoKeys(action?.label === 'Rückgängig', act);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only waits for whoever is about to press the button
    <div
      className={css.toast}
      onPointerEnter={() => setHasPointer(true)}
      onPointerLeave={() => setHasPointer(false)}
      onFocus={() => setHasFocus(true)}
      onBlur={() => setHasFocus(false)}
    >
      {isError && <WarningIcon size={20} weight="fill" aria-hidden />}
      <span className={css.text}>{text}</span>
      {action && (
        <button type="button" onClick={act}>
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
