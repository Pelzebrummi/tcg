import { WarningIcon } from '@phosphor-icons/react/Warning';
import { type PointerEvent, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { isWide } from '../app/screen.ts';
import { createStore, useStore } from '../app/store.ts';
import css from './Toaster.module.css';

export interface ToastOptions {
  /** error stays longer and is read out at once. With an action, a second try, it stays for a minute. */
  kind?: 'info' | 'error';
  /** With the label "Rückgängig", Ctrl+Z does the same. The message stays until a promise from `run` is settled. */
  action?: { label: string; run: () => unknown };
  /** Stays for a minute, too. Not on the phone, where a message lies on top of the list. */
  stays?: boolean;
  /** Without this message something would be lost. When others cover it, it waits below them for up to a minute. */
  isKept?: boolean;
  /** Not urgent: comes when nothing else is on screen that one can still do something about. */
  waits?: boolean;
  /** Whether there is nothing left to do about it. Asked before it comes back. */
  isOver?: () => boolean;
}
interface Toast extends ToastOptions {
  id: number;
  text: string;
  /** How long it is on screen when nobody touches it, in milliseconds. */
  time: number;
  /** When others have covered it, it comes back until then. */
  until: number;
  /** What its button does is not done yet. */
  isBusy?: boolean;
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

const drop = (gone: number): void => {
  const comesBack = ({ id, until, isOver }: Toast) => id !== gone && until - Date.now() >= LEAST && !isOver?.();
  messages.set(messages.get().filter(comesBack));
};

/** What the button does says itself how it went. Until then a second tap must not hit the message below this one. */
const act = ({ id, action }: Toast): void => {
  const work = action?.run();
  if (work instanceof Promise) {
    messages.set(messages.get().map((message) => (message.id === id ? { ...message, isBusy: true } : message)));
    void work.finally(() => drop(id));
  } else drop(id);
};

/** Takes the message with this action away for good, or all of them. */
export const dismissToast = (action?: ToastOptions['action']): void =>
  messages.set(action ? messages.get().filter((message) => message.action !== action) : []);

/** Whether one can still use this action, also when others cover its message. */
export const isOffered = (action: ToastOptions['action']): boolean =>
  messages.get().some((message) => message.action === action && !message.isOver?.());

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

/** In a text field the same keys take back what was typed there, and in an open form they are meant for that. */
const isUndo = ({ key, ctrlKey, metaKey, shiftKey, altKey, target }: KeyboardEvent): boolean =>
  (ctrlKey || metaKey) &&
  !shiftKey &&
  !altKey &&
  key.toLowerCase() === 'z' &&
  !document.querySelector('[role=dialog][data-open]') &&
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

const Message = ({ message }: { message: Toast }) => {
  const { id, text, kind, action, time, until, isBusy = false } = message;
  const isHidden = useSyncExternalStore(followVisibility, () => document.hidden);
  const [hasPointer, setHasPointer] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const isHeld = hasPointer || hasFocus || isHidden || isBusy;
  // A finger may be after what the message lies on. That must not make it stay for longer and longer.
  const [hasFinger, setHasFinger] = useState(false);
  const follow = (isOn: boolean) => (event: PointerEvent) =>
    event.pointerType === 'touch' ? setHasFinger(isOn) : setHasPointer(isOn);
  // One that has come back only gets what is left of its time.
  const left = useRef(Math.min(time, until - Date.now()));
  useEffect(() => {
    if (isHeld) left.current = time;
    if (isHeld || hasFinger) return;
    const since = Date.now();
    const timer = setTimeout(() => drop(id), left.current);
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - since;
    };
  }, [id, isHeld, hasFinger, time]);

  useUndoKeys(action?.label === 'Rückgängig' && !isBusy, () => act(message));
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only waits for whoever is about to press the button
    <div
      className={css.toast}
      onPointerEnter={follow(true)}
      onPointerLeave={follow(false)}
      onFocus={() => setHasFocus(true)}
      onBlur={() => setHasFocus(false)}
    >
      {kind === 'error' && <WarningIcon size={20} weight="fill" aria-hidden />}
      <span className={css.text}>{text}</span>
      {action && (
        <button type="button" aria-disabled={isBusy} onClick={() => isBusy || act(message)}>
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
        {message && message.kind !== 'error' && <Message key={message.id} message={message} />}
      </div>
      <div role="alert" aria-live="assertive">
        {message?.kind === 'error' && <Message key={message.id} message={message} />}
      </div>
    </div>
  );
};
