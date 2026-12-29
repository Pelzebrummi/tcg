import { usePlace } from '../../app/router.ts';

/** The pages about a card are opened from many places. The button only names one when there is nothing to go back to. */
export const useBack = () => {
  const { index, sheets } = usePlace();
  return { to: '/sammlung', label: index > sheets.length ? 'Zurück' : 'Sammlung' };
};
