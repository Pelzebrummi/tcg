import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { toast } from '../ui/Toaster.tsx';
import { messageOf } from './api.ts';
import { type About, isUnanswered } from './attempts.ts';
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
  message: string;
}

/** Tells a form from the next one of its kind: the sheet it was opened in, or its screen. */
const subjectOf = ({ key, sheets }: Place) => sheets.at(-1) ?? key;

/** The form that is opened again. */
let returning: Left | null = null;
/** The same for what is around a form on a screen that is still there. */
export const comingBack = createSignal<Pick<Left, 'form' | 'entered'>>();

/** What was entered in the form before, when it is being brought back. Everything in it starts with that. */
export const useReturned = <T>(form: string): T | undefined => {
  const [entered] = useState(() => {
    // It may not have come after all, because its entry is gone, and the next form is about something else.
    const isBack = returning?.form === form && subjectOf(returning.was) === subjectOf(router.place());
    return isBack ? (returning!.entered as T) : undefined;
  });
  return entered;
};

/** Offers to bring a form back. It names the card when the message does not follow on closing the form. */
const offer = (left: Left, name?: string) => {
  const text = isUnanswered(left.about) ? 'Kartei hat nicht geantwortet' : left.message;
  const bringBack = () => {
    returning = left;
    comingBack.emit(left);
    router.reopen(left.was);
  };
  toast(name ? `${name}: ${text}` : text, {
    kind: name ? 'error' : 'info',
    action: { label: 'Zurückholen', run: bringBack },
  });
};

/** The form that was open when the page was hidden, with the person who had filled it in. */
const open = remembered<Left & { user: number }>('open');
beforeSaving.on(() => open.clear());

/** After the page was loaded anew. Only once, and not to somebody else. */
export const offerOpenForm = (user: number): void => {
  if (open.size === 0) return;
  for (const left of open.values()) if (left.user === user) offer(left);
  open.clear();
  writeDown();
};

/** The forms that are being saved. A screen may be left and opened again meanwhile. */
const saving = createStore<ReadonlySet<unknown>>(new Set());

export interface FormState {
  /** Everything the form has to start with when it is brought back. A screen of its own keeps that with useKept. */
  entered?: unknown;
  /** There is something to lose. */
  isChanged: boolean;
  /** Of the card, for a message that comes when the form is long gone. */
  name: string;
  /** What has not happened, for example "Änderungen nicht gespeichert". */
  message: string;
  about: About;
}

/**
 * For every form with something to lose: `const [isSaving, run] = useUnsaved('edit', { … })`, used like useAction. The
 * form is saved when the work it runs succeeds. Whoever leaves it before that gets the offer to bring it back.
 */
export const useUnsaved = (
  form: string,
  { entered, isChanged, name, message, about }: FormState,
): [isSaving: boolean, run: (save: () => Promise<unknown>) => Promise<void>] => {
  const [was] = useState(router.place);
  const subject = subjectOf(was);
  const isSaving = useStore(saving).has(subject);
  const isSaved = useRef(false);
  const isLeft = useRef(false);
  const left: Left = { form, was, entered, about, message };
  const hasSomething = () => !isSaved.current && (isChanged || isUnanswered(about));

  const leave = useEffectEvent(() => {
    if (hasSomething()) offer(left);
  });
  const keep = useEffectEvent(() => {
    const user = queryClient.getQueryData(bootstrapQuery.queryKey)?.user.id;
    // Nobody is signed in any more, or the screen will still be there.
    if (user === undefined || was.sheets.length === 0) return;
    if (hasSomething() || isSaving) open.set(form, { ...left, user });
  });
  useEffect(() => {
    returning = null;
    const stopKeeping = beforeSaving.on(() => keep());
    const stop = router.subscribe(() => {
      const { key, sheets } = router.place();
      if (was.sheets.length > 0 ? key === was.key && sheets.length >= was.sheets.length : router.holds(was.key)) return;
      stop();
      stopKeeping();
      isLeft.current = true;
      // A number that is still being typed only counts when its field is left.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      // While it is being saved there is nothing to say yet.
      if (!saving.get().has(subjectOf(was))) setTimeout(leave);
    });
    return () => {
      stop();
      stopKeeping();
    };
  }, [was]);

  const run = async (save: () => Promise<unknown>) => {
    if (saving.get().has(subject)) return;
    saving.set(saving.get().union(new Set([subject])));
    try {
      await save();
      isSaved.current = true;
    } catch (error) {
      if (isLeft.current || router.place().key !== was.key) offer(left, name);
      else toast(messageOf(error), { kind: 'error' });
    } finally {
      saving.set(saving.get().difference(new Set([subject])));
    }
  };
  return [isSaving, run];
};
