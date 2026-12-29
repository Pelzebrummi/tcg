import css from './WaitingBadge.module.css';
import { useWaitingPhotos } from './waiting.ts';

/** On the tab of the scan screen: how many photos still wait for a confirmation. */
export const WaitingBadge = () => {
  const count = useWaitingPhotos().length;
  if (count === 0) return null;
  return (
    <span className={css.badge}>
      <span aria-hidden>{count > 99 ? '99+' : count}</span>
      <span className="visually-hidden">{`${count} noch nicht bestätigt`}</span>
    </span>
  );
};
