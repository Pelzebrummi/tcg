import { type ReactNode, useRef } from 'react';
import css from './SwipeRow.module.css';

export interface SwipeAction {
  label: string;
  icon: ReactNode;
  /** danger: red, for deleting. */
  kind?: 'normal' | 'danger';
  run: () => void;
}

/**
 * A list row that shows actions when it is pushed to the left. It uses the scrolling of the system, so it feels like
 * every other scrolling. The same actions must also exist elsewhere, because nobody has to find this gesture.
 */
export const SwipeRow = ({ actions, children }: { actions: SwipeAction[]; children: ReactNode }) => {
  const box = useRef<HTMLDivElement>(null);
  const close = () => box.current?.scrollTo({ left: 0, behavior: 'smooth' });
  return (
    <div ref={box} className={css.row}>
      <div className={css.content}>{children}</div>
      <div className={css.actions}>
        {actions.map(({ label, icon, kind, run }) => (
          <button
            key={label}
            type="button"
            className={kind === 'danger' ? css.danger : css.normal}
            // Keyboard and screen reader find the actions on the detail page.
            tabIndex={-1}
            onClick={() => {
              close();
              run();
            }}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>
    </div>
  );
};
