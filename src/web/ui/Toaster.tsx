import { WarningIcon } from '@phosphor-icons/react/Warning';
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { isWide } from '../app/screen.ts';
import { createStore, useStore } from '../app/store.ts';
import css from './Toaster.module.css';

export interface ToastOptions {
  /** error stays longer and is read out at once. With an action, a second try, it stays for a minute. */
  kind?: 'info' | 'error';
  /** With the label "Rückgängig", Ctrl+Z does the same. */
  action?: { label: string; run: () => void };
  /** Stays for a minute, too. Not on the phone, where a message lies on top of the list. */
  stays?: boolean;
  /** Without this message something would be lost. When others cover it, it waits below them for up to a minute. */
  isKept?: boolean;
  /** Not urgent: comes when nothing else is on screen that one can still do something about. */
  waits?: boolean;
}
interface Toast extends ToastOptions {
  id: number;
  text: string;
  /** How long it is on screen when nobody touches it, in milliseconds. */
  time: number;
  /** When others have covered it, it comes back until then. */
  until: number;
}

const MINUTE = 60_000;
/** In less time nobody can read a message that comes back and do something about it. */
const LEAST = 3000;

/** The last one is on screen. One can still do something about the others, so they come back when it has gone. */
const messages = createStore<readonly Toast[]>([]);
let count = 0;

const timeOf = ({ kind, action, stays }: ToastOptions): number => {
  // Before a second try, the person may first have to look after the connection.
  if ((kind === 'error' && action) || (stays && isWide())) return MINUTE;
  return kind === 'error' || action ? 7000 : 3500;
};

/** Says briefly what happened. A new message covers the one before. */
export const toast = (text: string, options: ToastOptions = {}): void => {
  const time = timeOf(options);
  const until = options.waits ? Number.POSITIVE_INFINITY : Date.now() + (options.isKept ? MINUTE : time);
  const message = { id: ++count, text, ...options, time, until };
  const others = messages.get().filter(({ action }) => action);
  messages.set(options.waits ? [message, ...others] : [...others, message]);
};

const drop = (gone: number): void =>
  messages.set(messages.get().filter(({ id, until }) => id !== gone && until - Date.now() >= LEAST));

/** Takes all messages away for good. */
export const dismissToast = (): void => messages.set([]);

/** Whether the message with this action is still there, also when others cover it. */
export const isOffered = (action: ToastOptions['action']): boolean =>
  messages.get().some((message) => message.action === action);

// No time passes while the app is not on screen.
let hiddenAt = Date.now();
const followVisibility = (listener: () => void) => {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
};
followVisibility(() => {
  if (document.hidden) hiddenAt = Date.now();
  else messages.set(messages.get().map((message) => ({ ...message, until: message.until + Date.now() - hiddenAt })));
});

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

const Message = ({ id, text, kind, action, time, until }: Toast) => {
  const isHidden = useSyncExternalStore(followVisibility, () => document.hidden);
  const [hasPointer, setHasPointer] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const isHeld = hasPointer || hasFocus || isHidden;
  // One that has come back only gets what is left of its time.
  const [left, setLeft] = useState(() => Math.min(time, until - Date.now()));
  useEffect(() => {
    if (isHeld) {
      setLeft(time);
      return;
    }
    const timer = setTimeout(() => drop(id), left);
    return () => clearTimeout(timer);
  }, [id, isHeld, left, time]);

  const act = () => {
    drop(id);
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
      {kind === 'error' && <WarningIcon size={20} weight="fill" aria-hidden />}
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
  const message = useStore(messages).at(-1);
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
