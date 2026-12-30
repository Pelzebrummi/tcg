import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { toast } from '../ui/Toaster.tsx';
import { type Place, router } from './router.ts';

/*
 * A form can be closed by accident: a sheet with a pull, a tap beside it or the back gesture, a screen with the back
 * gesture as well. It closes at once, as everything does. A message says that nothing was saved, and brings it back.
 */

/** Tells a form from the next one of its kind: the sheet it was opened in, or the address of its screen. */
const subjectOf = ({ path, sheets }: Place) => sheets.at(-1) ?? path;

/** The form that is opened again, with what was entered in it. */
let returning: { form: string; subject: unknown; entered: unknown } | null = null;

/** What was entered in the form before, when it is being brought back. Everything in it starts with that. */
export const useReturned = <T>(form: string): T | undefined => {
  const [entered] = useState(() => {
    // It may not have come after all, because its entry is gone, and the next form is about something else.
    const isBack = returning?.form === form && returning.subject === subjectOf(router.place());
    return isBack ? (returning!.entered as T) : undefined;
  });
  return entered;
};

/**
 * Offers to bring the form back when it is left for good. `entered` is everything it has to start with then, or null as
 * long as there is nothing to lose. The function it returns is to be called when all of it has been saved.
 */
export const useUnsaved = (form: string, entered: unknown, message: string): (() => void) => {
  const [was] = useState(router.place);
  const isSettled = useRef(false);
  const offer = useEffectEvent(() => {
    if (entered === null || isSettled.current) return;
    const bringBack = () => {
      returning = { form, subject: subjectOf(was), entered };
      router.reopen(was);
    };
    toast(message, { action: { label: 'Zurückholen', run: bringBack } });
  });
  useEffect(() => {
    returning = null;
    const stop = router.subscribe(() => {
      const { key, sheets } = router.place();
      if (was.sheets.length > 0 ? key === was.key && sheets.length >= was.sheets.length : router.holds(was.key)) return;
      stop();
      // A number that is still being typed only counts when its field is left.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      setTimeout(offer);
    });
    return stop;
  }, [was]);
  return useCallback(() => {
    isSettled.current = true;
  }, []);
};
