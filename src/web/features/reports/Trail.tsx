import { CaretRightIcon } from '@phosphor-icons/react/CaretRight';
import { useLayoutEffect, useRef } from 'react';
import css from './Trail.module.css';

export interface TrailProps {
  /** Name of the report, then the opened groups. The last one is on screen. */
  steps: readonly string[];
  onOpen: (depth: number) => void;
}

/** Shows how one got into a group and leads back to every step. */
export const Trail = ({ steps, onOpen }: TrailProps) => {
  const list = useRef<HTMLOListElement>(null);
  // In a long way the last steps are the ones one wants to go back to.
  useLayoutEffect(() => {
    // Not as the result of the effect: in current browsers scrolling returns a promise.
    list.current?.scrollTo(list.current.scrollWidth, 0);
  }, []);
  return (
    <nav aria-label="Weg in diese Gruppe">
      <ol ref={list} className={css.trail}>
        {steps.slice(0, -1).map((label, depth) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a step is its depth
          <li key={depth}>
            <button type="button" onClick={() => onOpen(depth)}>
              {label}
            </button>
            <CaretRightIcon size={12} weight="bold" aria-hidden />
          </li>
        ))}
        <li aria-current="page">{steps.at(-1)}</li>
      </ol>
    </nav>
  );
};
