import { type KeyboardEvent, type RefObject, useRef } from 'react';

/**
 * The arrow keys lead from the search field through the results and back. The focus really moves, so Enter opens a card
 * like a click does. Both parts get `onKeyDown`, the results get `ref` as well.
 */
export const useResultKeys = (field: RefObject<HTMLInputElement | null>, onPlus: (index: number) => void) => {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const rows = [...(ref.current?.querySelectorAll('li') ?? [])];
    const at = rows.findIndex((row) => row.contains(event.target as Node));
    if (at < 0 && event.target !== field.current) return;
    if (event.key === '+' && at >= 0) onPlus(at);
    else if (event.key === 'ArrowDown') rows[at + 1]?.querySelector<HTMLElement>('a, button')?.focus();
    else if (event.key === 'ArrowUp' && at === 0) field.current?.focus();
    else if (event.key === 'ArrowUp' && at > 0) rows[at - 1]!.querySelector<HTMLElement>('a, button')?.focus();
    else return;
    event.preventDefault();
  };
  return { ref, onKeyDown };
};
