import css from './Progress.module.css';

/** How far something is, from 0 to 1. The numbers belong next to it as text, the bar is only for the eye. */
export const Progress = ({ value }: { value: number }) => (
  <span className={css.track} aria-hidden>
    {value > 0 && <span className={css.bar} style={{ width: `${value * 100}%` }} />}
  </span>
);
