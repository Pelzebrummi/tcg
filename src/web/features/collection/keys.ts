import { type RefObject, useEffect, useEffectEvent } from 'react';
import { router } from '../../app/router.ts';
import { cardFrom, type Line } from './lines.ts';
import { type Choosing, SELECTION } from './selection.ts';

export interface CardKeysOptions {
  isOn: boolean;
  lines: readonly Line[];
  /** Cards stand next to each other, so the arrows to the left and right mean something. */
  isGrid: boolean;
  active: number | null;
  onActivate: (id: number | null) => void;
  choosing: Choosing;
  isChoosing: boolean;
  onChooseAll: () => void;
  onOpen: (id: number) => void;
  /** Deletes the chosen cards or the active one. */
  onRemove: () => void;
  search: RefObject<HTMLInputElement | null>;
  /** The arrow keys are used, so the cards should have the focus. */
  onFocus: () => void;
}

const ARROWS: Record<string, { down?: number; right?: number }> = {
  ArrowDown: { down: 1 },
  ArrowUp: { down: -1 },
  ArrowRight: { right: 1 },
  ArrowLeft: { right: -1 },
};

/** Keys that belong to something else: a sheet, a field one types into, or a button that has the focus. */
const isTaken = ({ target, key }: KeyboardEvent): boolean => {
  if (router.place().sheets.some(({ name }) => name !== SELECTION)) return true;
  if (!(target instanceof Element)) return false;
  if (target.matches('input:not([type=checkbox]), select, textarea')) return true;
  return (key === 'Enter' || key === ' ') && target.matches('a, button, input');
};

/** The collection by keyboard, on the desktop. */
export const useCardKeys = (options: CardKeysOptions): void => {
  const press = useEffectEvent((event: KeyboardEvent) => {
    const { lines, isGrid, active, onActivate, choosing, search } = options;
    const { key } = event;
    const isSearching = event.target === search.current && search.current !== null;
    if (event.defaultPrevented || event.isComposing || event.altKey) return;
    if (isTaken(event) && !(isSearching && key === 'ArrowDown')) return;

    const act = (action: () => void) => {
      event.preventDefault();
      action();
    };
    if (event.ctrlKey || event.metaKey) {
      if (key.toLowerCase() === 'a') act(options.onChooseAll);
      return;
    }
    const step = ARROWS[key];
    if (step && (isGrid || step.right === undefined)) {
      act(() => {
        const next = isSearching ? cardFrom(lines, null, {}) : cardFrom(lines, active, step);
        options.onFocus();
        if (next === null) return;
        if (event.shiftKey) choosing.extendTo(next, lines);
        else choosing.aim(next);
        onActivate(next);
      });
    } else if (key === '/') act(() => search.current?.focus());
    else if (key === 'Escape') {
      if (options.isChoosing) act(choosing.end);
      else if (active !== null) act(() => onActivate(null));
    } else if (key === 'Delete') {
      // Held for too long, it would delete one card after the other.
      if (!event.repeat) act(options.onRemove);
    } else if (active === null) return;
    else if (key === ' ') act(() => choosing.toggle(active));
    else if (key === 'Enter') act(() => options.onOpen(active));
  });

  const { isOn } = options;
  useEffect(() => {
    if (!isOn) return;
    const listen = (event: KeyboardEvent) => press(event);
    addEventListener('keydown', listen);
    return () => removeEventListener('keydown', listen);
  }, [isOn]);
};
