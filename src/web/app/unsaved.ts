import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { dismissToast, isOffered, type ToastOptions, toast } from '../ui/Toaster.tsx';
import { messageOf } from './api.ts';
import { type About, isUnanswered, renewAttempts } from './attempts.ts';
import { beforeSaving, remembered, writeDown } from './memory.ts';
import { bootstrapQuery, queryClient } from './queries.ts';
import { type Place, router } from './router.ts';
import { createSignal, createStore, useStore } from './store.ts';

/*
 * A form can be closed by accident: a sheet with a pull, a tap beside it or the back gesture, a screen with the back
 * gesture as well. It closes at once, as everything does, also while it is saving. And iOS may have thrown the page out
 * of memory with a form on it. In all these cases a message says that nothing was saved, and brings the form back.
 */

/** A form that is gone, with everything it has to start with when it comes back. */
interface Left {
  form: string;
  was: Place;
  entered: unknown;
  about: About;
  /** Of the card. */
  name: string;
  message: string;
  /** It got no answer. */
  isSent?: boolean;
}

/** Tells a form from the next one of its kind: the sheet it was opened in, or its screen. */
const subjectOf = ({ key, sheets }: Place) => sheets.at(-1) ?? key;

/** The form that is opened again. */
let returning: Left | null = null;
/** It may not have come after all, because its entry is gone, and the next form is about something else. */
const isReturning = (form: string) =>
  returning?.form === form && subjectOf(returning.was) === subjectOf(router.place());
/** The same for what is around a form on a screen that is still there. */
export const comingBack = createSignal<Pick<Left, 'form' | 'entered'>>();

/** What was entered in the form before, when it is being brought back. Everything in it starts with that. */
export const useReturned = <T>(form: string): T | undefined => {
  const [entered] = useState(() => (isReturning(form) ? (returning!.entered as T) : undefined));
  return entered;
};

/** What was lost with the page when it was hidden: the form that was open, and those that were just being offered. */
const lost = remembered<Left & { user: number }>('open');
const keep = (left: Left) => {
  const user = queryClient.getQueryData(bootstrapQuery.queryKey)?.user.id;
  // Without anybody signed in there is nobody to offer it to.
  if (user !== undefined) lost.set(String(lost.size), { ...left, user });
};
/** By the button that brings the form back. */
const offers = new Map<ToastOptions['action'], Left>();
/** What was saved or brought back must not be offered any more, whatever becomes of the page. */
const forget = (isDone: (left: Left) => boolean) => {
  for (const [key, left] of lost) if (isDone(left)) lost.delete(key);
  for (const [action, left] of offers) if (isDone(left)) dismissToast(action);
  writeDown();
};
beforeSaving.on(() => {
  lost.clear();
  for (const [action, left] of offers) {
    if (isOffered(action)) keep(left);
    else offers.delete(action);
  }
});

/** Offers to bring a form back. When that does not follow on closing it, the message has to stay for longer. */
const offer = (left: Left, isLate: boolean, isOver?: () => boolean) => {
  const isSent = isUnanswered(left.about);
  const text = isSent ? 'Kartei hat nicht geantwortet' : left.message;
  const bringBack = () => {
    forget(({ was }) => was === left.was);
    renewAttempts(left.about);
    returning = left;
    comingBack.emit(left);
    router.reopen(left.was);
  };
  const action = { label: 'Zurückholen', run: bringBack };
  offers.set(action, { ...left, isSent });
  const kind = isLate ? 'error' : 'info';
  toast(left.name ? `${left.name}: ${text}` : text, { kind, action, isKept: true, isOver });
};

/** After the page was loaded anew. Only once, and not to somebody else. */
export const offerOpenForm = (user: number): void => {
  if (lost.size === 0) return;
  const all = [...lost.values()];
  lost.clear();
  writeDown();
  for (const left of all) if (left.user === user) offer(left, true);
};

/** The forms that are being saved. A screen may be left and opened again meanwhile. */
const saving = createStore<ReadonlySet<unknown>>(new Set());

export interface FormState {
  /** Everything the form has to start with when it is brought back. A screen of its own keeps that with useKept. */
  entered?: unknown;
  /** It adds a card, of which another copy may be meant the next time. */
  isNew?: boolean;
  /** There is something to lose. */
  isChanged: boolean;
  /** Of the card, for a message that comes when the form is long gone. */
  name: string;
  /** What has not happened, for example "Änderungen nicht gespeichert". */
  message: string;
  about: About;
  /** Whether the entry was deleted here. Then nobody wants to hear any more what has become of the form. */
  isOver?: () => boolean;
}

/**
 * For every form with something to lose: `const [isSaving, run] = useUnsaved('edit', { … })`, used like useAction. The
 * form is saved when the work it runs succeeds. Whoever leaves it before that gets the offer to bring it back.
 */
export const useUnsaved = (
  form: string,
  { entered, isNew, isChanged, name, message, about, isOver }: FormState,
): [isSaving: boolean, run: (save: () => Promise<unknown>) => Promise<void>] => {
  const [was] = useState(router.place);
  const subject = subjectOf(was);
  const isSaving = useStore(saving).has(subject);
  // Someone wanted it back, even if it is just as it comes.
  const [isBack] = useState(() => isReturning(form));
  const isSaved = useRef(false);
  const isSent = useRef(false);
  const isLeft = useRef(false);
  const left: Left = { form, was, entered, about, name, message };
  // Another form about the same card may have sent something without an answer. That was said when it was closed.
  const hasSomething = () =>
    !isSaved.current && !isOver?.() && (isChanged || isBack || (isSent.current && isUnanswered(about)));

  const leave = useEffectEvent((isLate: boolean) => {
    if (hasSomething()) offer(left, isLate, isOver);
  });
  const hide = useEffectEvent(() => {
    // A screen of its own will still be there.
    if (was.sheets.length > 0 && (hasSomething() || isSaving)) keep(left);
  });
  const begin = useEffectEvent(() => {
    // On a screen of its own it can come back filled in after a long time.
    if (isChanged) renewAttempts(about);
  });
  useEffect(() => {
    returning = null;
    begin();
    const stopKeeping = beforeSaving.on(() => hide());
    const stop = router.subscribe(() => {
      const { key, sheets } = router.place();
      if (was.sheets.length > 0 ? key === was.key && sheets.length >= was.sheets.length : router.holds(was.key)) return;
      stop();
      stopKeeping();
      isLeft.current = true;
      // A number that is still being typed only counts when its field is left.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      // It has to give way to another one that comes back.
      const isLate = returning !== null;
      // While it is being saved there is nothing to say yet.
      if (!saving.get().has(subjectOf(was))) setTimeout(() => leave(isLate));
    });
    return () => {
      stop();
      stopKeeping();
    };
  }, [was]);

  const run = async (save: () => Promise<unknown>) => {
    if (saving.get().has(subject)) return;
    saving.set(saving.get().union(new Set([subject])));
    isSent.current = true;
    // Closed by now, it is not offered yet, and the page may go before there is an answer.
    const stopKeeping = beforeSaving.on(() => {
      if (isLeft.current && was.sheets.length > 0) keep(left);
    });
    // It would come back once the message about this one has gone.
    const isEarlierTry = (other: Left) => {
      if (other.about.card !== about.card || other.name !== name) return false;
      // Whether another copy has arrived is still unknown.
      return !(isNew && other.isSent) || JSON.stringify(other.entered) === JSON.stringify(entered);
    };
    try {
      await save();
      isSaved.current = true;
      forget((other) => other.was === was || isEarlierTry(other));
    } catch (error) {
      if (isOver?.()) return;
      if (isLeft.current || router.place().key !== was.key) offer(left, true, isOver);
      else toast(messageOf(error), { kind: 'error' });
    } finally {
      stopKeeping();
      saving.set(saving.get().difference(new Set([subject])));
    }
  };
  return [isSaving, run];
};
