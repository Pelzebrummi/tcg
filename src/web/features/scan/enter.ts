import { useEffect, useRef } from 'react';
import { router } from '../../app/router.ts';

/** Runs an action with Enter wherever the focus is, except on something that needs the key itself. */
export const useEnter = (isOn: boolean, action: () => void): void => {
  const latest = useRef(action);
  useEffect(() => {
    latest.current = action;
  });
  useEffect(() => {
    if (!isOn) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented) return;
      const target = event.target as Element;
      if (event.repeat) {
        // A key that is held down would press the button of one photo after the other.
        if (target.closest('button')) event.preventDefault();
        return;
      }
      if (target.closest('button, a, select, textarea')) return;
      // A question may lie above the sheet.
      if (router.place().sheets.at(-1)?.name === 'scan') latest.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOn]);
};
