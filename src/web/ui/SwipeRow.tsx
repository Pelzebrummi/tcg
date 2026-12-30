import { type ReactNode, type UIEvent, useRef } from 'react';
import css from './SwipeRow.module.css';

export interface SwipeAction {
  label: string;
  icon: ReactNode;
  /** danger: red, for deleting. */
  kind?: 'normal' | 'danger';
  run: () => void;
}

/** The row that is pushed open. As in Mail there is never more than one. */
let open: HTMLElement | null = null;
/** The finger came down while a row was open. On any row this touch does nothing else than closing it. */
let isSpent = false;
/** Where the open row stands in the window. */
let openAt = 0;

const setOpen = (row: HTMLElement | null) => {
  open = row;
  if (row) {
    openAt = row.getBoundingClientRect().top;
    addEventListener('pointerdown', onTouch);
    addEventListener('scroll', onScroll);
  } else {
    removeEventListener('pointerdown', onTouch);
    removeEventListener('scroll', onScroll);
  }
};
const close = () => {
  open?.scrollTo({ left: 0, behavior: 'smooth' });
  setOpen(null);
};
/** When cards arrive, a list also scrolls to keep its rows where they are. */
const onScroll = () => {
  if (open && Math.abs(open.getBoundingClientRect().top - openAt) > 2) close();
};
const onTouch = ({ target }: PointerEvent) => {
  if (!open?.contains(target as Node)) close();
};

/**
 * A list row that shows actions when it is pushed to the left. It uses the scrolling of the system, so it feels like
 * every other scrolling. The same actions must also exist elsewhere: nobody has to find this gesture, and keyboard and
 * screen reader pass by what is behind the row.
 */
export const SwipeRow = ({ actions, children }: { actions: SwipeAction[]; children: ReactNode }) => {
  const last = useRef(0);
  const follow = ({ currentTarget: row }: UIEvent<HTMLElement>) => {
    const isOpening = row.scrollLeft > last.current;
    // The system lets a row go a little beyond its edge.
    last.current = Math.max(0, row.scrollLeft);
    if (isOpening && row !== open) {
      close();
      setOpen(row);
    } else if (last.current === 0 && row === open) setOpen(null);
  };
  return (
    <div className={css.row} onScroll={follow}>
      <div
        className={css.content}
        onPointerDown={() => {
          // A row that has left with its screen counts as closed.
          isSpent = Boolean(open?.scrollLeft);
        }}
        onClickCapture={(event) => {
          if (!isSpent) return;
          isSpent = false;
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
      >
        {children}
      </div>
      <div className={css.actions} aria-hidden>
        {actions.map(({ label, icon, kind, run }) => (
          <button
            key={label}
            type="button"
            className={kind === 'danger' ? css.danger : css.normal}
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
