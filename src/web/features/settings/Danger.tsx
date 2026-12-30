import { WarningIcon } from '@phosphor-icons/react/Warning';
import { useQuery } from '@tanstack/react-query';
import { statusQuery } from '../../app/queries.ts';
import css from './settings.module.css';

/** Says before everything else why the whole collection will be lost. Nothing while it is safe. */
export const Danger = () => {
  const { data: status } = useQuery(statusQuery);
  if (!status?.danger) return null;
  return (
    <p className={css.danger} role="alert">
      <WarningIcon size={20} weight="fill" aria-hidden />
      {status.danger}
    </p>
  );
};
